import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SynonymEmbeddings } from "../../testing/embeddings";
import { watchVectorPreparation } from "../../testing/vector-preparation";
import { fsKnowledgeFolders as createKnowledgeFolders } from "../files/adapters/out/fs-knowledge-folders";
import {
	type KnowledgeMeaning,
	type KnowledgeMeaningReady,
	measuredMeaning,
} from "./domain/meaning";
import { fuseRanks, type KnowledgeHit } from "./domain/ranking";
import { createKnowledgeSearch } from "./test-support";
import type { KnowledgeSearch } from "./wire";

let dataDir: string;
let dir: string;
let embeddings: SynonymEmbeddings;
let ready: KnowledgeMeaningReady;
let search: KnowledgeSearch;

const watches = new WeakMap<
	KnowledgeSearch,
	ReturnType<typeof watchVectorPreparation>
>();

function open(
	options: Parameters<typeof createKnowledgeSearch>[1] = {},
): KnowledgeSearch {
	const watch = watchVectorPreparation();
	const opened = createKnowledgeSearch(dataDir, {
		onPreparation: watch.onEvent,
		...options,
	});
	watches.set(opened, watch);
	return opened;
}

const fake = (model = "fake-model"): KnowledgeMeaning => ({
	model,
	embeddings,
	query: (text) => text,
	ready: async () => ready,
});

beforeEach(async () => {
	dataDir = await mkdtemp(join(tmpdir(), "nightshift-meaning-"));
	dir = await createKnowledgeFolders(dataDir).ensure("p1");
	embeddings = new SynonymEmbeddings();
	ready = "ready";
	search = open({ meaning: fake() });
});
afterEach(async () => {
	search.close();
	await rm(dataDir, { recursive: true, force: true });
});

const put = async (path: string, text: string) => {
	await mkdir(join(dir, path, ".."), { recursive: true });
	await writeFile(join(dir, path), text);
};
const paths = (hits: KnowledgeHit[]) => hits.map((hit) => hit.path);

async function prepared(of: KnowledgeSearch = search, projectId = "p1") {
	for (let i = 0; i < 20; i++) {
		const status = await of.meaning(projectId);
		if (status.state === "on") return status;
		await watches.get(of)?.settled(projectId);
	}
	throw new Error("The vectors did not come.");
}

const FILES = {
	"cars.md": `# Garage\n\n${"Notes on the garage. ".repeat(55)}\n\n## Parking\n\nWhere to leave an automobile at night.\n`,
	"pets.md": "# Pets\n\nThe kitten sleeps all day.\n",
	"ops.md": "# Operations\n\nWe release on Fridays, never on Mondays.\n",
};

describe("search by meaning", () => {
	test("finds a file by meaning when its words are not there, at its section", async () => {
		for (const [path, text] of Object.entries(FILES)) await put(path, text);
		expect((await search.meaning("p1")).state).toMatch(/preparing|on/);
		const status = await prepared();
		expect(status).toEqual({
			state: "on",
			model: "fake-model",
			done: 4,
			total: 4,
			where: null,
			percent: null,
		});

		const hits = await search.search("p1", "vehicle storage");
		expect(hits[0]).toMatchObject({
			path: "cars.md",
			title: "Garage",
			section: "Parking",
			found: ["meaning"],
		});
		expect(hits[0]?.snippet).toEqual([
			{ text: "Where to leave an automobile at night.", match: false },
		]);
		expect(hits[0]?.score).toBeGreaterThan(0);
	});

	test("fuses words and meaning: a file both find comes first", async () => {
		for (const [path, text] of Object.entries(FILES)) await put(path, text);
		await put("deploy.md", "# Deploy\n\nHow we ship the app.\n");
		await prepared();
		const hits = await search.search("p1", "deploy");
		expect(hits[0]).toMatchObject({
			path: "deploy.md",
			found: ["words", "meaning"],
		});
		expect(paths(hits)).toContain("ops.md");
		expect(hits.find((hit) => hit.path === "ops.md")?.found).toEqual([
			"meaning",
		]);
		const scores = hits.map((hit) => hit.score);
		expect([...scores].sort((a, b) => b - a)).toEqual(scores);
	});

	test("with folders, finds by words and by meaning in those folders only", async () => {
		await put("results/cars.md", FILES["cars.md"]);
		await put("Results/cars.md", FILES["cars.md"]);
		await put("resultsx/cars.md", FILES["cars.md"]);
		await put("books/garage.md", FILES["cars.md"]);
		await put("books/deploy.md", "# Deploy\n\nHow we ship the app.\n");
		await put("results/deploy.md", "# Deploy\n\nHow we ship the app.\n");
		await put("ops.md", FILES["ops.md"]);
		await prepared();
		expect(paths(await search.search("p1", "vehicle storage"))).toContain(
			"results/cars.md",
		);
		const folders = ["books", "ops.md"];
		const meant = await search.search("p1", "vehicle storage", { folders });
		expect(paths(meant)).toEqual([
			"books/garage.md",
			"ops.md",
			"books/deploy.md",
		]);
		const both = await search.search("p1", "deploy", { folders });
		expect(paths(both)[0]).toBe("books/deploy.md");
		expect(paths(both).sort()).toEqual([
			"books/deploy.md",
			"books/garage.md",
			"ops.md",
		]);
		const words = await search.search("p1", "garage", {
			folders,
			mode: "words",
		});
		expect(paths(words)).toEqual(["books/garage.md"]);
		expect(await search.search("p1", "deploy", { folders: [] })).toEqual([]);
	});

	test("embeds only what changed, and forgets a file that went", async () => {
		for (const [path, text] of Object.entries(FILES)) await put(path, text);
		await prepared();
		expect(embeddings.embedded).toBe(4);

		embeddings.embedded = 0;
		await put("pets.md", "# Pets\n\nThe feline sleeps all day.\n");
		await rm(join(dir, "ops.md"));
		await search.refresh("p1");
		await prepared();
		expect(embeddings.embedded).toBe(1);
		expect(paths(await search.search("p1", "release"))).not.toContain("ops.md");
		expect((await search.meaning("p1")).total).toBe(3);
	});

	test("a file that moves keeps its vectors: nothing is embedded again, and it is found at its new place", async () => {
		for (const [path, text] of Object.entries(FILES)) await put(path, text);
		await prepared();
		const before = await search.search("p1", "vehicle", { mode: "meaning" });

		embeddings.embedded = 0;
		await rm(join(dir, "cars.md"));
		await put("moved/cars.md", FILES["cars.md"]);
		await search.refresh("p1");
		await prepared();
		expect(embeddings.embedded).toBe(0);
		const after = await search.search("p1", "vehicle", { mode: "meaning" });
		expect(after).toEqual(
			before.map((hit) =>
				hit.path === "cars.md" ? { ...hit, path: "moved/cars.md" } : hit,
			),
		);
		expect(paths(after)).toContain("moved/cars.md");
	});

	test("without Ollama, it finds by words only and says how it stands", async () => {
		ready = "no-ollama";
		for (const [path, text] of Object.entries(FILES)) await put(path, text);
		expect(await search.meaning("p1")).toEqual({
			state: "no-ollama",
			model: "fake-model",
			done: 0,
			total: 0,
			where: null,
			percent: null,
		});
		expect(await search.search("p1", "vehicle storage")).toEqual([]);
		expect(paths(await search.search("p1", "kitten"))).toEqual(["pets.md"]);
		expect(embeddings.embedded).toBe(0);

		ready = "no-model";
		expect((await search.meaning("p1")).state).toBe("no-model");

		ready = "ready";
		await prepared();
		expect(paths(await search.search("p1", "vehicle storage"))[0]).toBe(
			"cars.md",
		);
	});

	test("a query whose vector does not come is found by words", async () => {
		for (const [path, text] of Object.entries(FILES)) await put(path, text);
		await prepared();
		embeddings.embedQuery = async () => {
			throw new Error("Ollama went away");
		};
		expect(paths(await search.search("p1", "kitten"))).toEqual(["pets.md"]);
	});

	test("without a model it is off, and finds by words", async () => {
		const plain = open();
		try {
			await put("pets.md", FILES["pets.md"]);
			expect(await plain.meaning("p1")).toEqual({
				state: "off",
				model: null,
				done: 0,
				total: 0,
				where: null,
				percent: null,
			});
			expect(await plain.search("p1", "kitten")).toMatchObject([
				{ path: "pets.md", found: ["words"], section: "Pets", line: 1 },
			]);
		} finally {
			plain.close();
		}
	});

	test("another model builds the vectors again", async () => {
		for (const [path, text] of Object.entries(FILES)) await put(path, text);
		await prepared();
		search.close();
		embeddings.embedded = 0;
		search = open({ meaning: fake("other-model") });
		await prepared();
		expect(embeddings.embedded).toBe(4);
	});

	test("a model picked while it runs builds the vectors again, and off turns it off", async () => {
		let now: KnowledgeMeaning | null = fake();
		search.close();
		search = open({ meaning: () => now });
		for (const [path, text] of Object.entries(FILES)) await put(path, text);
		await prepared();
		expect(embeddings.embedded).toBe(4);

		embeddings.embedded = 0;
		now = fake("other-model");
		const status = await prepared();
		expect(status.model).toBe("other-model");
		expect(embeddings.embedded).toBe(4);
		expect(paths(await search.search("p1", "vehicle storage"))[0]).toBe(
			"cars.md",
		);

		now = null;
		expect((await search.meaning("p1")).state).toBe("off");
		expect(paths(await search.search("p1", "vehicle storage"))).toEqual([]);
	});

	test("while the model downloads, it says how far, and where Ollama is", async () => {
		ready = "downloading";
		search.close();
		search = open({
			meaning: {
				...fake(),
				where: "studio.local",
				downloaded: () => 42,
			},
		});
		await put("pets.md", FILES["pets.md"]);
		expect(await search.meaning("p1")).toEqual({
			state: "downloading",
			model: "fake-model",
			done: 0,
			total: 0,
			where: "studio.local",
			percent: 42,
		});
		expect(paths(await search.search("p1", "kitten"))).toEqual(["pets.md"]);
	});
});

const long = (heading: string, word: string) =>
	`## ${heading}\n\n${`${word} `.repeat(Math.ceil(1000 / (word.length + 1))).trim()}\n`;

describe("a section's vector", () => {
	test("stays when its section moves: only new text is embedded", async () => {
		await put(
			"guide.md",
			`${long("Start", "note")}\n${long("Cars", "automobile")}\n${long("Cats", "kitten")}`,
		);
		await prepared();
		expect(embeddings.embedded).toBe(3);

		embeddings.embedded = 0;
		await put(
			"guide.md",
			`${long("Start", "note")}\n${long("Money", "price")}\n${long("Cars", "automobile")}\n${long("Cats", "kitten")}`,
		);
		await prepared();
		expect(embeddings.embedded).toBe(1);
		const [hit] = await search.search("p1", "vehicle");
		expect(hit).toMatchObject({ path: "guide.md", section: "Cars" });
		expect(hit?.line).toBeGreaterThan(5);
	});

	test("two sections with the same text share a vector, and a hit goes to the first", async () => {
		const same = long("Pets", "kitten");
		await put("twice.md", `${long("Cars", "automobile")}\n${same}\n${same}`);
		const status = await prepared();
		expect(status.total).toBe(3);
		expect(embeddings.embedded).toBe(2);
		const [hit] = await search.search("p1", "feline");
		expect(hit).toMatchObject({ path: "twice.md", section: "Pets", line: 5 });
	});

	test("of a file that changed still finds the file, at its start, until the next preparation", async () => {
		await put("pets.md", FILES["pets.md"]);
		await prepared();
		let release!: () => void;
		const held = new Promise<void>((resolve) => {
			release = resolve;
		});
		const real = embeddings.embedDocuments.bind(embeddings);
		embeddings.embedDocuments = async (texts) => {
			await held;
			return real(texts);
		};
		await put("pets.md", "# Pets\n\nSomething else sleeps here: a cat.\n");
		const hits = await search.search("p1", "feline");
		release();
		expect(hits[0]).toMatchObject({
			path: "pets.md",
			section: null,
			line: 1,
		});
		expect(hits[0]?.snippet[0]?.text).toContain("The kitten sleeps");
		await prepared();
	});
});

describe("a preparation that fails", () => {
	test("says failed, keeps the words working, and comes back on the clock", async () => {
		let clock = 1_000;
		search.close();
		search = open({ meaning: fake(), clock: () => clock });
		const warned = spyOn(console, "warn").mockImplementation(() => {});
		try {
			await put("pets.md", FILES["pets.md"]);
			const real = embeddings.embedDocuments.bind(embeddings);
			embeddings.embedDocuments = async () => {
				throw new Error("Ollama stopped.");
			};
			await search.meaning("p1");
			await watches.get(search)?.settled("p1");
			expect(await search.meaning("p1")).toEqual({
				state: "failed",
				model: "fake-model",
				done: 0,
				total: 1,
				where: null,
				percent: null,
			});
			expect(paths(await search.search("p1", "kitten"))).toEqual(["pets.md"]);

			embeddings.embedDocuments = real;
			clock += 59_999;
			expect((await search.meaning("p1")).state).toBe("failed");

			clock += 1;
			expect((await prepared()).state).toBe("on");
		} finally {
			warned.mockRestore();
		}
	});
});

describe("the floor of a model", () => {
	test("a file found by meaning alone must be close enough: a query nothing matches finds nothing", async () => {
		search.close();
		search = open({ meaning: { ...fake(), floor: 0.5 } });
		for (const [path, text] of Object.entries(FILES)) await put(path, text);
		await prepared();
		const loose = open({ meaning: fake() });
		await prepared(loose);
		expect(paths(await loose.search("p1", "money"))).toHaveLength(3);
		loose.close();

		expect(await search.search("p1", "money")).toEqual([]);
		expect(paths(await search.search("p1", "vehicle"))).toEqual(["cars.md"]);
		const fridays = await search.search("p1", "Fridays");
		expect(fridays[0]?.path).toBe("ops.md");
	});

	test("qwen3-embedding has its floor, a model without one has none", () => {
		const measured = (model: string) =>
			measuredMeaning({
				model,
				embeddings,
				ready: async () => "ready",
			}) as KnowledgeMeaning;
		expect(measured("qwen3-embedding:0.6b").closeAt).toBe(0.6);
		expect(measured("some-other-model").closeAt).toBeUndefined();
		expect(measured("qwen3-embedding:0.6b").closeNotesAt).toBe(0.78);
		expect(measured("some-other-model").closeNotesAt).toBeUndefined();
		expect(measured("qwen3-embedding:0.6b").floor).toBe(0.5);
		const other = measured("qwen3-embedding:4b");
		expect(other.floor).toBeUndefined();
		expect(other.query("Why?")).toEndWith("Query:Why?");
		expect(measured("some-other-model").query("Why?")).toBe("Why?");
		expect(measured("some-other-model").floor).toBeUndefined();
	});
});

describe("reciprocal rank fusion", () => {
	test("adds weight / (60 + rank) from each list, best first", () => {
		const fused = fuseRanks([
			{ keys: ["a", "b", "c"], weight: 1 },
			{ keys: ["c", "a"], weight: 1 },
		]);
		expect(fused.map((f) => f.key)).toEqual(["a", "c", "b"]);
		expect(fused[0]?.score).toBeCloseTo(1 / 61 + 1 / 62);
		expect(fused[1]?.score).toBeCloseTo(1 / 63 + 1 / 61);
		expect(fused[2]?.score).toBeCloseTo(1 / 62);
	});

	test("a list with more weight wins a tie of ranks", () => {
		const fused = fuseRanks([
			{ keys: ["a", "b"], weight: 1 },
			{ keys: ["b", "a"], weight: 2 },
		]);
		expect(fused.map((f) => f.key)).toEqual(["b", "a"]);
		expect(fused[0]?.score).toBeCloseTo(1 / 62 + 2 / 61);
	});

	test("keeps the first list's order on a tie, and takes empty lists", () => {
		expect(
			fuseRanks([
				{ keys: ["a"], weight: 1 },
				{ keys: ["b"], weight: 1 },
			]).map((f) => f.key),
		).toEqual(["a", "b"]);
		expect(
			fuseRanks([
				{ keys: [], weight: 1 },
				{ keys: [], weight: 1 },
			]),
		).toEqual([]);
	});
});
