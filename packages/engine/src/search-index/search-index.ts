import { Database } from "bun:sqlite";
import { rmSync } from "node:fs";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import type { EmbeddingsInterface } from "@langchain/core/embeddings";
import { KNOWLEDGE_SEARCH_FILE } from "@nightshift/flows";
import {
	areVersions,
	fileSketch,
	sectionInside,
	sketchBytes,
	sketchOf,
} from "./file-sketch";
import { mapStamp, sectionTexts, storedVectors } from "./map-reads";
import {
	createSearchTables,
	fillOwners,
	folderClause,
	modelOfVectors,
	SCHEMA_VERSION,
	TABLES,
	VECTOR_TABLES,
	VERSION_WITHOUT_OWNERS,
} from "./tables";
import {
	markEmbedded,
	type SectionsToEmbed,
	sectionsToEmbed,
} from "./vector-files";
import { BunSqliteRecordManager, BunSqliteVectorStore } from "./vectors";
import { wordShares } from "./word-shares";

const SNIPPET_TOKENS = 32;
const BODY_COLUMN = 3;
const HEADING_COLUMN = 2;

export const MATCH_OPEN = "\u0002";
export const MATCH_CLOSE = "\u0003";

type IndexedFileStamp = {
	path: string;
	size: number;
	changedAt: number;
};

export type IndexedSection = {
	id: string;
	heading: string | null;
	headingPath: string;
	line: number;
	page: number | null;
	text: string;
};

type VectorModel = { model: string; embeddings: EmbeddingsInterface };

export type IndexedFile = {
	id: number;
	path: string;
	size: number;
	mtimeMs: number;
	sha256: string;
};

export type IndexedFileWrite =
	| { file: IndexedFileStamp; row: IndexedFile; same: true }
	| {
			file: IndexedFileStamp;
			row: IndexedFile | undefined;
			same: false;
			sha256: string;
			title: string;
			sections: readonly IndexedSection[];
	  };

export type WordSection = {
	id: number;
	fileId: number;
	path: string;
	title: string;
	heading: string | null;
	line: number;
	page: number | null;
	score: number;
};

export type ExcerptRow = {
	id: number;
	text: string;
	snippet: string;
	inHeading: number;
};

export type SearchStore = ReturnType<typeof createSearchStore>;

export function createSearchStore(
	dataDir: string,
	options: { onVectorsGone?: () => void } = {},
) {
	const root = join(dataDir, "knowledge");
	const file = join(root, KNOWLEDGE_SEARCH_FILE);
	let db: Database | null = null;
	let vectorModel: string | null = null;
	let opening = 0;
	let round = 0;
	const vectorStores = new Map<
		string,
		{ embeddings: EmbeddingsInterface; store: BunSqliteVectorStore }
	>();

	function create(): Database {
		const sqlite = new Database(file, { create: true });
		sqlite.run("PRAGMA journal_mode = WAL");
		sqlite.run("PRAGMA synchronous = NORMAL");
		const { user_version } = sqlite
			.query<{ user_version: number }, []>("PRAGMA user_version")
			.get() ?? { user_version: 0 };
		const ownerless = user_version === VERSION_WITHOUT_OWNERS;
		if (user_version !== SCHEMA_VERSION && !ownerless) {
			for (const table of TABLES) sqlite.run(`DROP TABLE IF EXISTS ${table}`);
		}
		createSearchTables(sqlite);
		if (ownerless) {
			const filled = fillOwners(sqlite);
			console.info(
				`[knowledge] wrote the owner of ${filled} sections in the search index. The sections and their vectors stay.`,
			);
		}
		sqlite.run(`PRAGMA user_version = ${SCHEMA_VERSION}`);
		return sqlite;
	}

	const sketches = new Map<number, Uint32Array>();

	function forget(): void {
		sketches.clear();
		opening += 1;
		round += 1;
		vectorStores.clear();
		vectorModel = null;
		options.onVectorsGone?.();
	}

	function discard(): void {
		try {
			db?.close();
		} catch {}
		db = null;
		forget();
		for (const suffix of ["", "-wal", "-shm"]) {
			rmSync(`${file}${suffix}`, { force: true });
		}
	}

	function opened(): Database {
		if (!db) throw new Error("The search index is closed.");
		return db;
	}

	function align(sqlite: Database, model: string, force = false): void {
		if (vectorModel === model && !force) return;
		const kept = modelOfVectors(sqlite);
		vectorModel = model;
		if (kept === model && !force) return;
		for (const table of VECTOR_TABLES) sqlite.run(`DELETE FROM ${table}`);
		round += 1;
		sqlite
			.query(
				"INSERT INTO meta (key, value) VALUES ('model', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
			)
			.run(model);
		vectorStores.clear();
		options.onVectorsGone?.();
	}

	function sectionDroppers(sqlite: Database) {
		const texts = sqlite.prepare(
			"DELETE FROM texts WHERE rowid IN (SELECT id FROM sections WHERE file_id = ?)",
		);
		const owners = sqlite.prepare(
			"DELETE FROM owners WHERE id IN (SELECT id FROM sections WHERE file_id = ?)",
		);
		const sections = sqlite.prepare("DELETE FROM sections WHERE file_id = ?");
		return (fileId: number) => {
			texts.run(fileId);
			owners.run(fileId);
			sections.run(fileId);
		};
	}

	const sketchAt = (fileId: number) => {
		const known = sketches.get(fileId);
		if (known) return known;
		const sketch = sketchOf(
			opened()
				.query<{ sketch: Uint8Array }, [number]>(
					"SELECT sketch FROM files WHERE id = ?",
				)
				.get(fileId)?.sketch ?? null,
		);
		sketches.set(fileId, sketch);
		return sketch;
	};

	return {
		async open(): Promise<void> {
			if (db) return;
			await mkdir(root, { recursive: true });
			forget();
			try {
				db = create();
			} catch {
				discard();
				db = create();
			}
		},
		isOpen: () => db !== null,
		opening: () => opening,
		close(): void {
			sketches.clear();
			db?.close();
			db = null;
			forget();
		},
		async healing<T>(work: () => Promise<T>): Promise<T> {
			try {
				return await work();
			} catch (error) {
				if (
					!/malformed|not a database|SQLITE_CORRUPT|SQLITE_NOTADB/i.test(
						String(error),
					)
				) {
					throw error;
				}
				discard();
				return work();
			}
		},

		files(projectId: string): Map<string, IndexedFile> {
			return new Map(
				opened()
					.query<IndexedFile, [string]>(
						"SELECT id, path, size, changed_at AS mtimeMs, sha256 FROM files WHERE project_id = ?",
					)
					.all(projectId)
					.map((row) => [row.path, row]),
			);
		},
		removeFiles(rows: readonly IndexedFile[]): void {
			sketches.clear();
			const sqlite = opened();
			const dropSections = sectionDroppers(sqlite);
			const dropFile = sqlite.prepare("DELETE FROM files WHERE id = ?");
			sqlite.transaction(() => {
				for (const row of rows) {
					dropSections(row.id);
					dropFile.run(row.id);
				}
			})();
		},
		writeFiles(projectId: string, batch: readonly IndexedFileWrite[]): boolean {
			sketches.clear();
			const sqlite = opened();
			const dropSections = sectionDroppers(sqlite);
			const addFile = sqlite.prepare<
				{ id: number },
				[string, string, number, number, string, string, Uint8Array]
			>(
				"INSERT INTO files (project_id, path, size, changed_at, sha256, title, sketch) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id",
			);
			const setFile = sqlite.prepare(
				"UPDATE files SET size = ?, changed_at = ?, sha256 = ?, title = ?, sketch = ? WHERE id = ?",
			);
			const touchFile = sqlite.prepare(
				"UPDATE files SET size = ?, changed_at = ? WHERE id = ?",
			);
			const addSection = sqlite.prepare<
				{ id: number },
				[
					number,
					number,
					string,
					string | null,
					string,
					number,
					number | null,
					string,
				]
			>(
				"INSERT INTO sections (file_id, ord, section_id, heading, heading_path, line, page, text) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id",
			);
			const addText = sqlite.prepare(
				"INSERT INTO texts (rowid, path, title, heading, body) VALUES (?, ?, ?, ?, ?)",
			);
			const addOwner = sqlite.prepare(
				"INSERT INTO owners (id, project_id, file_id) VALUES (?, ?, ?)",
			);
			let moved = false;
			sqlite.transaction(() => {
				for (const item of batch) {
					const f = item.file;
					if (item.same) {
						touchFile.run(f.size, f.changedAt, item.row.id);
						continue;
					}
					moved = true;
					const sketch = sketchBytes(
						fileSketch(item.sections.map((section) => section.text)),
					);
					let id = item.row?.id;
					if (id === undefined) {
						id = (
							addFile.get(
								projectId,
								f.path,
								f.size,
								f.changedAt,
								item.sha256,
								item.title,
								sketch,
							) as { id: number }
						).id;
					} else {
						setFile.run(
							f.size,
							f.changedAt,
							item.sha256,
							item.title,
							sketch,
							id,
						);
						dropSections(id);
					}
					for (const [ord, section] of item.sections.entries()) {
						const { heading, headingPath, line, page, text } = section;
						const added = addSection.get(
							id,
							ord,
							section.id,
							heading,
							headingPath,
							line,
							page,
							text,
						) as { id: number };
						addText.run(added.id, f.path, item.title, heading ?? "", text);
						addOwner.run(added.id, projectId, id);
					}
				}
			})();
			return moved;
		},

		sectionsWithWords(
			projectId: string,
			match: string,
			limit: number,
			folders?: readonly string[],
		): WordSection[] {
			const within = folders ? folderClause(folders) : null;
			return opened()
				.query<WordSection, (string | number)[]>(
					`SELECT s.id AS id, f.id AS fileId, f.path AS path, f.title AS title, s.heading AS heading, s.line AS line, s.page AS page,
						-top.ranked AS score
					FROM (
						SELECT t.rowid AS id, bm25(texts, 3.0, 5.0, 2.0, 1.0) AS ranked
						FROM texts t JOIN owners o ON o.id = t.rowid${within ? " JOIN files f ON f.id = o.file_id" : ""}
						WHERE texts MATCH ? AND o.project_id = ?${within ? ` AND (${within.sql})` : ""}
						ORDER BY ranked LIMIT ?
					) top JOIN sections s ON s.id = top.id JOIN files f ON f.id = s.file_id
					ORDER BY top.ranked, top.id`,
				)
				.all(match, projectId, ...(within?.params ?? []), limit);
		},
		sectionsWithWord(match: string): number[] {
			return opened()
				.query<unknown, [string]>("SELECT rowid FROM texts WHERE texts MATCH ?")
				.values(match)
				.map((row) => Number(row[0]));
		},
		excerpts(match: string, ids: readonly number[]): ExcerptRow[] {
			if (ids.length === 0) return [];
			return opened()
				.query<ExcerptRow, (string | number)[]>(
					`SELECT s.id AS id, s.text AS text,
						snippet(texts, ${BODY_COLUMN}, '${MATCH_OPEN}', '${MATCH_CLOSE}', '…', ${SNIPPET_TOKENS}) AS snippet,
						instr(highlight(texts, ${HEADING_COLUMN}, '${MATCH_OPEN}', ''), '${MATCH_OPEN}') > 0 AS inHeading
					FROM texts t JOIN sections s ON s.id = t.rowid
					WHERE texts MATCH ? AND t.rowid IN (${ids.map(() => "?").join(", ")})`,
				)
				.all(match, ...ids);
		},
		wordShares: (words: readonly { text: string; prefix: boolean }[]) =>
			wordShares(opened(), words),
		fileAt(projectId: string, path: string) {
			return opened()
				.query<
					{ id: number; title: string; size: number; changedAt: number },
					[string, string]
				>(
					"SELECT id, title, size, changed_at AS changedAt FROM files WHERE project_id = ? AND path = ?",
				)
				.get(projectId, path);
		},
		versions(a: number, b: number): boolean {
			return areVersions(sketchAt(a), sketchAt(b));
		},
		holdsText(fileId: number, text: string): boolean {
			return sectionInside(text, sketchAt(fileId));
		},
		sectionText(id: number): string | null {
			return (
				opened()
					.query<{ text: string }, [number]>(
						"SELECT text FROM sections WHERE id = ?",
					)
					.get(id)?.text ?? null
			);
		},
		section(fileId: number, id: string) {
			return opened()
				.query<
					{
						heading: string | null;
						line: number;
						page: number | null;
						text: string;
					},
					[number, string]
				>(
					"SELECT heading, line, page, text FROM sections WHERE file_id = ? AND section_id = ? ORDER BY ord LIMIT 1",
				)
				.get(fileId, id);
		},
		firstSection(fileId: number) {
			return opened()
				.query<
					{
						heading: string | null;
						line: number;
						page: number | null;
						text: string;
					},
					[number]
				>(
					"SELECT heading, line, page, text FROM sections WHERE file_id = ? ORDER BY ord LIMIT 1",
				)
				.get(fileId);
		},
		sectionsToEmbed: (projectId: string): SectionsToEmbed =>
			sectionsToEmbed(opened(), projectId, round),
		markEmbedded(projectId: string, change: SectionsToEmbed): void {
			if (change.round !== round) return;
			markEmbedded(opened(), projectId, change);
		},
		sectionCount(projectId: string): number {
			return (
				opened()
					.query<{ n: number }, [string]>(
						"SELECT count(*) AS n FROM sections s JOIN files f ON f.id = s.file_id WHERE f.project_id = ? AND s.text != ''",
					)
					.get(projectId)?.n ?? 0
			);
		},

		sectionTexts: (
			projectId: string,
			limits: { maxBytes: number; maxBytesPerFile: number },
		) => sectionTexts(opened(), projectId, limits),
		mapStamp: (projectId: string) => mapStamp(opened(), projectId),
		storedVectors: (projectId: string, model: string, limit: number) =>
			storedVectors(opened(), projectId, model, limit),

		noteVectors(projectId: string, model: string): Map<string, Float32Array> {
			const sqlite = opened();
			if (modelOfVectors(sqlite) !== model) return new Map();
			return new Map(
				sqlite
					.query<{ hash: string; vec: Uint8Array }, [string]>(
						"SELECT hash, vec FROM note_vectors WHERE project_id = ?",
					)
					.all(projectId)
					.map(({ hash, vec }) => [hash, new Float32Array(vec.slice().buffer)]),
			);
		},
		noteHashes(projectId: string, model: string): Set<string> {
			const sqlite = opened();
			if (modelOfVectors(sqlite) !== model) return new Set();
			return new Set(
				sqlite
					.query<{ hash: string }, [string]>(
						"SELECT hash FROM note_vectors WHERE project_id = ?",
					)
					.all(projectId)
					.map(({ hash }) => hash),
			);
		},
		writeNoteVectors(
			projectId: string,
			model: string,
			rows: readonly { hash: string; vector: readonly number[] }[],
		): void {
			const sqlite = opened();
			align(sqlite, model);
			const put = sqlite.prepare(
				"INSERT OR REPLACE INTO note_vectors (project_id, hash, vec) VALUES (?, ?, ?)",
			);
			sqlite.transaction(() => {
				for (const { hash, vector } of rows) {
					put.run(
						projectId,
						hash,
						new Uint8Array(new Float32Array(vector).buffer),
					);
				}
			})();
		},
		keepNoteVectors(projectId: string, hashes: readonly string[]): void {
			const sqlite = opened();
			const keep = new Set(hashes);
			const gone = sqlite
				.query<{ hash: string }, [string]>(
					"SELECT hash FROM note_vectors WHERE project_id = ?",
				)
				.all(projectId)
				.filter(({ hash }) => !keep.has(hash));
			const drop = sqlite.prepare(
				"DELETE FROM note_vectors WHERE project_id = ? AND hash = ?",
			);
			sqlite.transaction(() => {
				for (const { hash } of gone) drop.run(projectId, hash);
			})();
		},

		vectorsFor(projectId: string, model: VectorModel): BunSqliteVectorStore {
			const sqlite = opened();
			align(sqlite, model.model);
			const kept = vectorStores.get(projectId);
			if (kept?.embeddings === model.embeddings) return kept.store;
			const store = new BunSqliteVectorStore(
				model.embeddings,
				sqlite,
				projectId,
			);
			vectorStores.set(projectId, { embeddings: model.embeddings, store });
			return store;
		},
		recordsOf: (projectId: string) =>
			new BunSqliteRecordManager(opened(), `knowledge:${projectId}`),
		vectorModel: () => vectorModel,
		resetVectors(model: string): void {
			align(opened(), model, true);
		},
	};
}
