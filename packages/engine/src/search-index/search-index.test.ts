import { Database } from "bun:sqlite";
import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Document } from "@langchain/core/documents";
import { KNOWLEDGE_SEARCH_FILE } from "@nightshift/flows";
import { sectionId } from "../knowledge/search/domain/sections";
import { SynonymEmbeddings } from "../testing/embeddings";
import { createSearchStore, type SearchStore } from "./search-index";

let dataDir: string;
let store: SearchStore;
let gone: number;

const indexFile = () => join(dataDir, "knowledge", KNOWLEDGE_SEARCH_FILE);
const model = (name: string, embeddings = new SynonymEmbeddings()) => ({
	model: name,
	embeddings,
});

beforeEach(async () => {
	dataDir = await mkdtemp(join(tmpdir(), "nightshift-store-"));
	gone = 0;
	store = createSearchStore(dataDir, {
		onVectorsGone: () => {
			gone += 1;
		},
	});
});
afterEach(async () => {
	store.close();
	await rm(dataDir, { recursive: true, force: true });
});

function write(path: string, texts: string[], sha256 = "sha") {
	store.writeFiles("p1", [
		{
			file: { path, title: path, size: 1, changedAt: 1 } as never,
			row: store.files("p1").get(path),
			same: false,
			sha256,
			title: "Title",
			sections: texts.map((text, line) => ({
				id: sectionId(path, "Title", "", text),
				heading: null,
				headingPath: "",
				line: line + 1,
				page: null,
				text,
			})),
		},
	]);
}

describe("the index file", () => {
	test("of another schema version is built again, its vector tables too", async () => {
		await mkdir(join(dataDir, "knowledge"), { recursive: true });
		const old = new Database(indexFile(), { create: true });
		old.run(
			"CREATE TABLE vectors (project_id TEXT, id TEXT, text TEXT, metadata TEXT, vec BLOB)",
		);
		old.run(
			"INSERT INTO vectors VALUES ('p1', 'old', 'text', '{}', x'00000000')",
		);
		old.run("PRAGMA user_version = 4");
		old.close();

		await store.open();
		expect(store.vectorsFor("p1", model("fake-model")).count()).toBe(0);
	});

	test("every table is there once it opened: a vector store needs no schema of its own", async () => {
		await store.open();
		write("a.md", ["A car."]);
		const vectors = store.vectorsFor("p1", model("fake-model"));
		await vectors.addDocuments([new Document({ pageContent: "A car." })], {
			ids: ["one"],
		});
		await store.recordsOf("p1").update(["one"], { groupIds: ["a.md"] });
		expect(vectors.count()).toBe(1);
		expect(await store.recordsOf("p1").listKeys()).toEqual(["one"]);
	});

	test("that is closed reads nothing, and opens again", async () => {
		await store.open();
		write("a.md", ["A car."]);
		store.close();
		expect(store.isOpen()).toBe(false);
		expect(() => store.files("p1")).toThrow();
		await store.open();
		expect([...store.files("p1").keys()]).toEqual(["a.md"]);
	});
});

describe("what the Map reads", () => {
	test("the sections by file, as far as the limits go, and how many files that left out", async () => {
		await store.open();
		write("a.md", ["One.", "Two.", "Three."]);
		write("b.md", ["Four."]);
		write("c.md", ["Five."]);
		write("d.md", [""]);
		expect(
			store.sectionTexts("p1", { maxBytes: 1_000, maxBytesPerFile: 1_000 }),
		).toEqual({
			read: [
				{ path: "a.md", sections: ["One.", "Two.", "Three."] },
				{ path: "b.md", sections: ["Four."] },
				{ path: "c.md", sections: ["Five."] },
			],
			filesLeftOut: 0,
		});
		expect(
			store.sectionTexts("p1", { maxBytes: 1_000, maxBytesPerFile: 4 }).read[0],
		).toEqual({ path: "a.md", sections: ["One."] });
		expect(
			store.sectionTexts("p1", { maxBytes: 16, maxBytesPerFile: 1_000 }),
		).toEqual({
			read: [
				{ path: "a.md", sections: ["One.", "Two.", "Three."] },
				{ path: "b.md", sections: ["Four."] },
			],
			filesLeftOut: 1,
		});
		expect(
			store.sectionTexts("p2", { maxBytes: 1_000, maxBytesPerFile: 1_000 }),
		).toEqual({ read: [], filesLeftOut: 0 });
	});

	async function embed(path: string, title = "Title") {
		const texts = store
			.sectionsToEmbed("p1")
			.sections.filter((s) => s.path === path);
		await store.vectorsFor("p1", model("fake-model")).addVectors(
			texts.map((_, at) => [at + 1, 0]),
			texts.map(
				(section) =>
					new Document({
						pageContent: section.text,
						metadata: { path, title, section_id: section.section_id },
					}),
			),
		);
	}

	test("the first section of each file first, so a cut leaves no file out", async () => {
		await store.open();
		write("a.md", ["A one.", "A two.", "A three."]);
		write("b.md", ["B one.", "B two."]);
		await embed("a.md");
		await embed("b.md");
		const read = (limit: number) =>
			store
				.storedVectors("p1", "fake-model", limit)
				.map(({ path, vector }) => [path, vector[0]]);
		expect(read(2)).toEqual([
			["a.md", 1],
			["b.md", 1],
		]);
		expect(read(3)).toEqual([
			["a.md", 1],
			["b.md", 1],
			["a.md", 2],
		]);
		expect(read(99)).toHaveLength(5);
	});

	test("no vector of a section that went, of a file that went, or of another model", async () => {
		await store.open();
		write("a.md", ["A one."]);
		write("b.md", ["B one."]);
		await embed("a.md");
		await embed("b.md");
		write("a.md", ["Another text."]);
		store.removeFiles([store.files("p1").get("b.md") as never]);
		expect(store.storedVectors("p1", "fake-model", 9)).toEqual([]);
		expect(store.storedVectors("p1", "other-model", 9)).toEqual([]);
		expect(store.vectorsFor("p1", model("fake-model")).count()).toBe(2);
	});
});

describe("a section's row", () => {
	test("has an id from its path and text, whatever its place in the file", async () => {
		await store.open();
		write("a.md", ["A car.", "A kitten."]);
		const before = store.sectionsToEmbed("p1").sections;
		write("a.md", ["New first.", "A car.", "A kitten."]);
		const after = store.sectionsToEmbed("p1").sections;
		expect(after.map((s) => s.section_id).slice(1)).toEqual(
			before.map((s) => s.section_id),
		);
		expect(before[0]?.section_id).toBe(
			sectionId("a.md", "Title", "", "A car."),
		);

		const file = store.fileAt("p1", "a.md");
		const moved = store.section(file?.id ?? 0, before[0]?.section_id ?? "");
		expect(moved).toMatchObject({ line: 2, text: "A car." });
	});

	test("knows two versions of one file by their text, and the text a file holds", async () => {
		await store.open();
		const rules =
			"Each week the team walks the six sites on the north quay and the two sites at the old lock. At each site we read the water level by eye and compare it with the sensor.";
		const power =
			"The gateway on the north quay ran on 71 percent at the end of the week. We change the pack when it falls under 35 percent.";
		write("v1.md", [rules, "Site N4 showed a gap of 5.", power]);
		write("v2.md", [`${rules} All eight sites were walked.`, power]);
		write("other.md", [
			"A car is in the garage, and nobody knows whose it is.",
		]);
		const id = (path: string) => store.fileAt("p1", path)?.id ?? 0;
		expect(store.versions(id("v1.md"), id("v2.md"))).toBe(true);
		expect(store.versions(id("v1.md"), id("other.md"))).toBe(false);
		expect(store.versions(id("v1.md"), 999)).toBe(false);
		expect(store.holdsText(id("v2.md"), power)).toBe(true);
		expect(store.holdsText(id("other.md"), power)).toBe(false);
		write("v2.md", ["A boat is in the harbour, and nobody knows whose it is."]);
		expect(store.versions(id("v1.md"), id("v2.md"))).toBe(false);
	});

	test("without text gets no vector", async () => {
		await store.open();
		write("a.md", ["", "A car."]);
		expect(store.sectionCount("p1")).toBe(1);
		expect(store.sectionsToEmbed("p1").sections.map((s) => s.text)).toEqual([
			"A car.",
		]);
	});
});

describe("the sections to embed", () => {
	const paths = () => {
		const { whole, files, gone, sections } = store.sectionsToEmbed("p1");
		return {
			whole,
			files: files.map((file) => file.path),
			gone,
			texts: sections.map((section) => section.text),
		};
	};

	test("are all sections until a round is marked, then only the files that changed or went", async () => {
		await store.open();
		write("a.md", ["A one.", "A two."], "a1");
		write("b.md", ["B one."], "b1");
		write("c.md", ["C one."], "c1");
		expect(paths()).toEqual({
			whole: true,
			files: ["a.md", "b.md", "c.md"],
			gone: [],
			texts: ["A one.", "A two.", "B one.", "C one."],
		});
		store.vectorsFor("p1", model("fake-model"));
		store.markEmbedded("p1", store.sectionsToEmbed("p1"));
		expect(paths()).toEqual({ whole: false, files: [], gone: [], texts: [] });

		write("a.md", ["A one.", "A three."], "a2");
		store.removeFiles([store.files("p1").get("b.md") as never]);
		write("c.md", [""], "c2");
		expect(paths()).toEqual({
			whole: false,
			files: ["a.md", "c.md"],
			gone: ["b.md"],
			texts: ["A one.", "A three."],
		});
		store.markEmbedded("p1", store.sectionsToEmbed("p1"));
		expect(paths()).toEqual({ whole: false, files: [], gone: [], texts: [] });
	});

	test("are all sections again after another model, and a mark from before it counts for nothing", async () => {
		await store.open();
		write("a.md", ["A one."], "a1");
		store.vectorsFor("p1", model("first"));
		const before = store.sectionsToEmbed("p1");
		store.vectorsFor("p1", model("second"));
		store.markEmbedded("p1", before);
		expect(paths()).toMatchObject({ whole: true, files: ["a.md"] });
		store.markEmbedded("p1", store.sectionsToEmbed("p1"));
		store.vectorsFor("p1", model("first"));
		expect(paths()).toMatchObject({ whole: true, files: ["a.md"] });
	});
});

describe("the model of the vectors", () => {
	test("another model drops the vectors and says so, the same one does not", async () => {
		await store.open();
		const first = model("first");
		const vectors = store.vectorsFor("p1", first);
		await vectors.addDocuments([new Document({ pageContent: "A car." })], {
			ids: ["one"],
		});
		const after = gone;
		expect(store.vectorsFor("p1", first)).toBe(vectors);
		expect(gone).toBe(after);

		expect(store.vectorsFor("p1", model("second")).count()).toBe(0);
		expect(store.vectorModel()).toBe("second");
		expect(gone).toBe(after + 1);
	});

	test("is kept in the file: the same model after a restart keeps its vectors", async () => {
		await store.open();
		const first = model("first");
		await store
			.vectorsFor("p1", first)
			.addDocuments([new Document({ pageContent: "A car." })], {
				ids: ["one"],
			});
		store.close();
		await store.open();
		expect(store.vectorModel()).toBeNull();
		expect(store.vectorsFor("p1", first).count()).toBe(1);
	});
});

describe("the share of sections with a word", () => {
	test("counts each form of the word once per section, a prefix for every word it starts", async () => {
		await store.open();
		write("a.md", ["Invoices go out.", "An invoice.", "Outside."]);
		write("b.md", ["Nothing here."]);
		expect(
			store.wordShares([
				{ text: "invoicing", prefix: false },
				{ text: "out", prefix: true },
				{ text: "go out", prefix: false },
				{ text: "kitten", prefix: false },
			]),
		).toEqual([0.5, 0.5, 0.25, 0]);
	});

	test("is nothing in an index with no section", async () => {
		await store.open();
		expect(store.wordShares([{ text: "car", prefix: false }])).toEqual([0]);
	});
});
