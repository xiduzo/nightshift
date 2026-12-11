import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Document } from "@langchain/core/documents";
import { KNOWLEDGE_SEARCH_FILE } from "@nightshift/flows";
import { sectionId } from "../knowledge/search/domain/sections";
import { SynonymEmbeddings } from "../testing/embeddings";
import { createSearchStore, type SearchStore } from "./search-index";
import { folderClause } from "./tables";

const WORDS =
	"garage parking night release friday monday river budget invoice outreach monitor alert research paper summary draft review schedule gate flow step outcome input secret profile connection energy solar battery forecast price market client meeting notes plan sprint retro story ticket deploy server backup restore archive mail letter report chart table".split(
		" ",
	);
const PROJECTS = ["p1", "p2"];
const FILES = 90;

let dataDir: string;
let store: SearchStore;

const indexFile = () => join(dataDir, "knowledge", KNOWLEDGE_SEARCH_FILE);

beforeEach(async () => {
	dataDir = await mkdtemp(join(tmpdir(), "nightshift-words-"));
	store = createSearchStore(dataDir);
	await store.open();
});
afterEach(async () => {
	store.close();
	await rm(dataDir, { recursive: true, force: true });
});

function dice(seed: number) {
	let state = seed >>> 0 || 1;
	return () => {
		state ^= state << 13;
		state >>>= 0;
		state ^= state >>> 17;
		state ^= state << 5;
		state >>>= 0;
		return state / 0x1_0000_0000;
	};
}

function sectionsOf(seed: number) {
	const next = dice(seed * 2654435761 + 7);
	const word = () => WORDS[Math.floor(next() ** 2 * WORDS.length)] as string;
	const count = 1 + Math.floor(next() * 4);
	return Array.from({ length: count }, (_, at) => ({
		heading: next() < 0.6 ? `${word()} ${word()}` : null,
		text: Array.from({ length: 3 + Math.floor(next() ** 3 * 150) }, word).join(
			" ",
		),
		line: at * 10 + 1,
	}));
}

const pathOf = (at: number) => `area-${at % 4}/note-${at}.md`;

function write(projectId: string, at: number, seed: number) {
	const path = pathOf(at);
	const title = `Note ${WORDS[seed % WORDS.length]}`;
	store.writeFiles(projectId, [
		{
			file: { path, size: seed, changedAt: seed },
			row: store.files(projectId).get(path),
			same: false,
			sha256: `sha-${seed}`,
			title,
			sections: sectionsOf(seed).map(({ heading, text, line }) => ({
				id: sectionId(path, title, heading ?? "", text),
				heading,
				headingPath: heading ?? "",
				line,
				page: null,
				text,
			})),
		},
	]);
}

function fill() {
	for (let at = 0; at < FILES; at++) {
		for (const [nth, projectId] of PROJECTS.entries()) {
			write(projectId, at, at % 9 === 8 ? at - 4 : at + nth * 1000);
		}
	}
}

function joinedBeforeTheSort(
	projectId: string,
	match: string,
	limit: number,
	folders?: readonly string[],
) {
	const within = folders ? folderClause(folders) : null;
	const db = new Database(indexFile(), { readonly: true });
	try {
		return db
			.query<{ id: number; score: number }, (string | number)[]>(
				`SELECT s.id AS id, f.id AS fileId, f.path AS path, f.title AS title, s.heading AS heading, s.line AS line, s.page AS page,
					-bm25(texts, 3.0, 5.0, 2.0, 1.0) AS score
				FROM texts t JOIN sections s ON s.id = t.rowid JOIN files f ON f.id = s.file_id
				WHERE texts MATCH ? AND f.project_id = ?${within ? ` AND (${within.sql})` : ""}
				ORDER BY bm25(texts, 3.0, 5.0, 2.0, 1.0) LIMIT ?`,
			)
			.all(match, projectId, ...(within?.params ?? []), limit);
	} finally {
		db.close();
	}
}

const MATCHES = [
	'"garage"',
	'"table"',
	'"garage" OR "night"',
	'"budget" OR "river" OR "invoice" OR "alert" OR "paper"',
	'"gar"*',
	'"sol"* OR "market" OR "note"',
	'"area"',
	'"nowhere"',
];
const LIMITS = [1, 7, 200];
const FOLDERS = [undefined, ["area-1"], ["area-1", "area-3/note-3.md"], []];

function expectTheSameEverywhere() {
	let rows = 0;
	for (const projectId of PROJECTS) {
		for (const match of MATCHES) {
			for (const limit of LIMITS) {
				for (const folders of FOLDERS) {
					const found = store.sectionsWithWords(
						projectId,
						match,
						limit,
						folders,
					);
					expect(found).toEqual(
						joinedBeforeTheSort(projectId, match, limit, folders) as never,
					);
					rows += found.length;
				}
			}
		}
	}
	return rows;
}

describe("the sections with words", () => {
	test("are the rows, the order and the scores of one statement that joins every match before the sort", () => {
		fill();
		expect(expectTheSameEverywhere()).toBeGreaterThan(1_000);
	});

	test("are cut inside a group of equal scores at the same row", () => {
		fill();
		const all = joinedBeforeTheSort("p1", '"garage" OR "night"', 200);
		const tie = all.findIndex(
			(row, at) => at > 0 && row.score === all[at - 1]?.score,
		);
		expect(tie).toBeGreaterThan(0);
		expect(store.sectionsWithWords("p1", '"garage" OR "night"', tie)).toEqual(
			all.slice(0, tie) as never,
		);
	});

	test("follow the files that change and the files that go", () => {
		fill();
		for (let at = 0; at < FILES; at += 3) write("p1", at, at + 5000);
		const gone = [...store.files("p2").values()].filter(
			(_, at) => at % 4 === 0,
		);
		store.removeFiles(gone);
		expect(expectTheSameEverywhere()).toBeGreaterThan(1_000);
		expect(
			store
				.sectionsWithWords("p2", '"area"', 200)
				.filter((row) => gone.some((file) => file.id === row.fileId)),
		).toEqual([]);
	});
});

describe("an index file from before each section had its owner", () => {
	test("gets the owners in place: the same sections come back and the vectors stay", async () => {
		fill();
		const vectors = store.vectorsFor("p1", {
			model: "fake-model",
			embeddings: new SynonymEmbeddings(),
		});
		await vectors.addDocuments([new Document({ pageContent: "A car." })], {
			ids: ["one"],
		});
		const sections = PROJECTS.reduce(
			(sum, projectId) => sum + store.sectionCount(projectId),
			0,
		);
		store.close();
		const before = new Database(indexFile());
		before.run("DROP TABLE owners");
		before.run("PRAGMA user_version = 7");
		before.close();

		const said = spyOn(console, "info").mockImplementation(() => {});
		try {
			await store.open();
			expect(said.mock.calls.flat().join(" ")).toContain(
				`the owner of ${sections} sections`,
			);
		} finally {
			said.mockRestore();
		}
		expect(expectTheSameEverywhere()).toBeGreaterThan(1_000);
		expect(
			store
				.vectorsFor("p1", {
					model: "fake-model",
					embeddings: new SynonymEmbeddings(),
				})
				.count(),
		).toBe(1);

		store.close();
		const saidAgain = spyOn(console, "info").mockImplementation(() => {});
		try {
			await store.open();
			expect(saidAgain.mock.calls).toEqual([]);
		} finally {
			saidAgain.mockRestore();
		}
	});
});
