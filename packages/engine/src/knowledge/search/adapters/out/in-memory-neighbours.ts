import {
	inMemoryKnowledgeFolders,
	type MemoryFolders,
} from "../../../files/adapters/out/in-memory-knowledge-folders";
import { inMemoryFolderChanges } from "../../../sync/adapters/out/in-memory-folder-changes";
import type { MeaningModel, SearchIndex } from "../../application/ports";
import type { KnowledgeMeaning } from "../../domain/meaning";
import { shingles } from "../../domain/ranking";
import { inMemoryFileTexts } from "./in-memory-file-texts";
import { inMemorySectionSplitter } from "./in-memory-section-splitter";
import { inMemoryVectorIndexing } from "./in-memory-vector-indexing";

export function inMemoryMeaningModel(meaning: KnowledgeMeaning | null = null) {
	let now = meaning;
	const twin = {
		set(next: KnowledgeMeaning | null) {
			now = next;
		},
		current: () => now,
	};
	return twin satisfies MeaningModel;
}

type TwinSection = {
	id: string;
	heading: string | null;
	headingPath: string;
	line: number;
	page: number | null;
	text: string;
};

type TwinFile = {
	id: number;
	projectId: string;
	path: string;
	size: number;
	mtimeMs: number;
	sha256: string;
	title: string;
	sections: TwinSection[];
};

type TwinHit = { pageContent: string; metadata: Record<string, unknown> };

export function inMemorySearchIndex() {
	const files = new Map<number, TwinFile>();
	const nearest = new Map<string, [TwinHit, number][]>();
	const notes = new Map<string, Map<string, Float32Array>>();
	let stored: { path: string; vector: Float32Array }[] = [];
	let nextId = 1;
	let opened = false;
	let openings = 0;
	let model: string | null = null;
	let round = 0;
	const embedded = new Map<string, Map<string, string>>();
	const ofProject = (projectId: string) =>
		[...files.values()]
			.filter((f) => f.projectId === projectId)
			.sort((a, b) => a.path.localeCompare(b.path));
	const align = (next: string) => {
		if (model !== null && model !== next) {
			nearest.clear();
			notes.clear();
			embedded.clear();
			round += 1;
		}
		model = next;
	};
	const matches: string[] = [];
	const rowId = (f: TwinFile, s: TwinSection) =>
		f.id * 10_000 + f.sections.indexOf(s);
	const hayOf = (f: TwinFile, s: TwinSection) =>
		`${f.path} ${f.title} ${s.heading ?? ""} ${s.text}`.toLowerCase();
	const termsOf = (match: string) => ({
		terms: [...match.matchAll(/"([^"]*)"/g)].map((m) =>
			(m[1] ?? "").toLowerCase(),
		),
		any: match.includes(" OR "),
	});
	const warmed: string[] = [];
	const sectionsOf = (projectFiles: TwinFile[]) =>
		projectFiles.flatMap((f) =>
			f.sections
				.filter((s) => s.text !== "")
				.map((s) => ({
					path: f.path,
					title: f.title,
					heading_path: s.headingPath,
					text: s.text,
					section_id: s.id,
				})),
		);
	const runsOf = (fileId: number) =>
		shingles(
			files
				.get(fileId)
				?.sections.map((section) => section.text)
				.join("\n") ?? "",
		);
	const shared = (part: ReadonlySet<string>, whole: ReadonlySet<string>) =>
		[...part].filter((run) => whole.has(run)).length / part.size;
	const writeFiles: SearchIndex["writeFiles"] = (projectId, batch) => {
		let moved = false;
		for (const item of batch) {
			const { path, size, changedAt } = item.file;
			if (item.same) {
				const kept = files.get(item.row.id);
				if (kept) Object.assign(kept, { size, mtimeMs: changedAt });
				continue;
			}
			moved = true;
			const id = item.row?.id ?? nextId++;
			files.set(id, {
				id,
				projectId,
				path,
				size,
				mtimeMs: changedAt,
				sha256: item.sha256,
				title: item.title,
				sections: [...item.sections],
			});
		}
		return moved;
	};
	const twin = {
		matches,
		warmed,
		seed(
			projectId: string,
			file: { path: string; title: string; texts: string[]; sha256?: string },
		) {
			const row = ofProject(projectId).find((f) => f.path === file.path);
			writeFiles(projectId, [
				{
					file: { path: file.path, size: 1, changedAt: 1 },
					row: row && { ...row },
					same: false,
					sha256: file.sha256 ?? `sha-${file.path}`,
					title: file.title,
					sections: file.texts.map((text, at) => ({
						id: `${file.path}#${at}`,
						heading: null,
						headingPath: "",
						line: at + 1,
						page: null,
						text,
					})),
				},
			]);
		},
		setNearest(projectId: string, hits: [TwinHit, number][]) {
			nearest.set(projectId, hits);
		},
		setStored(vectors: { path: string; vector: Float32Array }[]) {
			stored = vectors;
		},
		async open() {
			if (opened) return;
			opened = true;
			openings += 1;
		},
		isOpen: () => opened,
		opening: () => openings,
		close() {
			opened = false;
			openings += 1;
		},
		healing: <T>(work: () => Promise<T>) => work(),
		files(projectId: string) {
			return new Map(
				ofProject(projectId).map(({ id, path, size, mtimeMs, sha256 }) => [
					path,
					{ id, path, size, mtimeMs, sha256 },
				]),
			);
		},
		removeFiles(rows) {
			for (const row of rows) files.delete(row.id);
		},
		writeFiles,
		sectionsWithWords(projectId, match, limit, folders) {
			matches.push(match);
			const { terms, any } = termsOf(match);
			const within = (path: string) =>
				!folders || folders.some((f) => path === f || path.startsWith(`${f}/`));
			return ofProject(projectId)
				.filter((f) => within(f.path))
				.flatMap((f) =>
					f.sections
						.map((s) => ({
							id: rowId(f, s),
							fileId: f.id,
							path: f.path,
							title: f.title,
							heading: s.heading,
							line: s.line,
							page: s.page,
							score: terms.filter((term) => hayOf(f, s).includes(term)).length,
						}))
						.filter((row) =>
							any ? row.score > 0 : row.score === terms.length,
						),
				)
				.sort((a, b) => b.score - a.score)
				.slice(0, limit);
		},
		sectionsWithWord(match) {
			const { terms } = termsOf(match);
			return [...files.values()].flatMap((f) =>
				f.sections
					.filter((s) => terms.some((term) => hayOf(f, s).includes(term)))
					.map((s) => rowId(f, s)),
			);
		},
		excerpts(match, ids) {
			const { terms } = termsOf(match);
			const has = (text: string | null) =>
				terms.some((term) => (text ?? "").toLowerCase().includes(term));
			return [...files.values()].flatMap((f) =>
				f.sections
					.filter((s) => ids.includes(rowId(f, s)))
					.map((s) => ({
						id: rowId(f, s),
						text: s.text,
						snippet: has(s.text) ? `\u0002${s.text}\u0003` : s.text,
						inHeading: has(s.heading) ? 1 : 0,
					})),
			);
		},
		wordShares(words) {
			const texts = [...files.values()].flatMap((f) =>
				f.sections.map((s) =>
					`${f.path} ${f.title} ${s.heading ?? ""} ${s.text}`.toLowerCase(),
				),
			);
			if (texts.length === 0) return words.map(() => 0);
			return words.map(
				({ text }) =>
					texts.filter((hay) => hay.includes(text.toLowerCase())).length /
					texts.length,
			);
		},
		fileAt(projectId, path) {
			const f = ofProject(projectId).find((file) => file.path === path);
			return f
				? { id: f.id, title: f.title, size: f.size, changedAt: f.mtimeMs }
				: null;
		},
		versions: (a, b) => {
			const [small, large] = [runsOf(a), runsOf(b)].sort(
				(one, other) => one.size - other.size,
			) as [Set<string>, Set<string>];
			return small.size >= 16 && shared(small, large) >= 0.7;
		},
		holdsText: (fileId, text) => {
			const runs = shingles(text);
			return runs.size >= 8 && shared(runs, runsOf(fileId)) >= 0.9;
		},
		sectionText(id) {
			for (const f of files.values()) {
				const s = f.sections.find((one) => rowId(f, one) === id);
				if (s) return s.text;
			}
			return null;
		},
		section(fileId, id) {
			const s = files.get(fileId)?.sections.find((one) => one.id === id);
			return s
				? { heading: s.heading, line: s.line, page: s.page, text: s.text }
				: null;
		},
		firstSection(fileId) {
			const s = files.get(fileId)?.sections[0];
			return s
				? { heading: s.heading, line: s.line, page: s.page, text: s.text }
				: null;
		},
		sectionsToEmbed(projectId) {
			const kept = embedded.get(projectId) ?? new Map<string, string>();
			const all = ofProject(projectId);
			const behind = all.filter(
				(f) => f.sha256 === "" || kept.get(f.path) !== f.sha256,
			);
			const here = new Set(all.map((f) => f.path));
			return {
				whole: kept.size === 0,
				files: behind.map(({ path, sha256 }) => ({ path, sha256 })),
				gone: [...kept.keys()].filter((path) => !here.has(path)).sort(),
				sections: sectionsOf(behind),
				round,
			};
		},
		markEmbedded(projectId, change) {
			if (change.round !== round) return;
			const kept = embedded.get(projectId) ?? new Map<string, string>();
			for (const file of change.files) kept.set(file.path, file.sha256);
			for (const path of change.gone) kept.delete(path);
			embedded.set(projectId, kept);
		},
		sectionCount: (projectId) => sectionsOf(ofProject(projectId)).length,
		sectionTexts(projectId) {
			return {
				read: ofProject(projectId).map((f) => ({
					path: f.path,
					sections: f.sections.map((s) => s.text).filter((t) => t !== ""),
				})),
				filesLeftOut: 0,
			};
		},
		mapStamp: (projectId) =>
			JSON.stringify([
				ofProject(projectId).map((f) => [f.path, f.sha256]),
				nearest.get(projectId)?.length ?? 0,
				model,
			]),
		storedVectors: (_projectId, of, limit) =>
			of === model ? stored.slice(0, limit) : [],
		noteVectors: (projectId, of) =>
			of === model ? new Map(notes.get(projectId)) : new Map(),
		noteHashes: (projectId, of) =>
			of === model ? new Set(notes.get(projectId)?.keys()) : new Set(),
		writeNoteVectors(projectId, of, rows) {
			align(of);
			const kept = notes.get(projectId) ?? new Map();
			for (const { hash, vector } of rows) {
				kept.set(hash, new Float32Array(vector));
			}
			notes.set(projectId, kept);
		},
		keepNoteVectors(projectId, hashes) {
			const kept = notes.get(projectId);
			for (const hash of kept?.keys() ?? []) {
				if (!hashes.includes(hash)) kept?.delete(hash);
			}
		},
		vectorsFor(projectId, of) {
			align(of.model);
			return {
				count: () => nearest.get(projectId)?.length ?? 0,
				warm: async () => {
					warmed.push(projectId);
				},
				similaritySearchVectorWithScore: async (_query, k, filter) =>
					(nearest.get(projectId) ?? [])
						.filter(([hit]) => !filter || filter(hit))
						.slice(0, k),
			};
		},
		vectorModel: () => model,
		resetVectors(of) {
			nearest.clear();
			notes.clear();
			embedded.clear();
			round += 1;
			model = of;
		},
	} satisfies SearchIndex & Record<string, unknown>;
	return twin;
}

export function fakeMeaning(
	overrides: Partial<KnowledgeMeaning> = {},
): KnowledgeMeaning {
	return {
		model: "fake-model",
		embeddings: {
			embedDocuments: async (texts) => texts.map(() => [1, 0]),
			embedQuery: async () => [1, 0],
		},
		query: (text) => text,
		ready: async () => "ready",
		...overrides,
	};
}

export function inMemorySearchPorts() {
	const folders: MemoryFolders = new Map();
	return {
		index: inMemorySearchIndex(),
		folders: inMemoryKnowledgeFolders(folders),
		folderChanges: inMemoryFolderChanges(folders),
		meaning: inMemoryMeaningModel(),
		fileTexts: inMemoryFileTexts(),
		sectionSplitter: inMemorySectionSplitter(),
		vectorIndexing: inMemoryVectorIndexing(),
	};
}
