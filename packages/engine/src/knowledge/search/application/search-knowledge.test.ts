import { describe, expect, spyOn, test } from "bun:test";
import {
	fakeMeaning,
	inMemorySearchPorts,
} from "../adapters/out/in-memory-neighbours";
import { createVectorStates } from "../domain/vector-states";
import { searchKnowledge } from "./search-knowledge";

function searchPorts(on = true) {
	const ports = inMemorySearchPorts();
	const refreshed: string[] = [];
	const queries = { failed: false };
	return {
		...ports,
		refreshed,
		queries,
		search: searchKnowledge({
			index: ports.index,
			meaning: ports.meaning,
			meaningOn: async () => on,
			refresh: async ({ projectId }) => {
				refreshed.push(projectId);
				return { files: 0, indexed: 0, removed: 0 };
			},
			states: createVectorStates(),
			queries,
		}),
	};
}

const PLACE =
	"Choose a spot where the post stands in water at the lowest tide of the year. Keep it out of the path of boats and at least four metres from a ladder. Ask the harbour master before you choose, because some walls may not be drilled.";
const PAINT =
	"Paint the scale in black and white blocks of ten centimetres. Write the number of each metre in red, above the block where the metre starts. Use two coats of marine paint and let each coat dry for a day.";

const hit = (path: string, similarity: number) =>
	[
		{ pageContent: path, metadata: { path, section_id: `${path}#0` } },
		similarity,
	] as [{ pageContent: string; metadata: Record<string, unknown> }, number];

describe("searchKnowledge", () => {
	test("finds by words after a refresh, each file once at its best section", async () => {
		const t = searchPorts();
		t.index.seed("p1", {
			path: "a.md",
			title: "Cars",
			texts: ["A car.", "A fast car."],
		});
		t.index.seed("p1", { path: "b.md", title: "Pets", texts: ["A kitten."] });
		const hits = await t.search({ projectId: "p1", text: "car" });
		expect(t.refreshed).toEqual(["p1"]);
		expect(hits).toEqual([
			{
				path: "a.md",
				title: "Cars",
				age: { day: "1970-01-01", of: "changed" },
				section: null,
				line: 1,
				page: null,
				snippet: [{ text: "A car.", match: true }],
				text: "A car.",
				score: 2 / 61,
				found: ["words"],
				match: "all",
				words: ["car"],
				also: [
					{
						section: null,
						line: 2,
						page: null,
						snippet: [{ text: "A fast car.", match: true }],
						text: "A fast car.",
					},
				],
			},
		]);
		expect(t.index.matches).toEqual(['"car"*']);
	});

	test("finds nothing for a query with no word, and does not refresh", async () => {
		const t = searchPorts();
		expect(await t.search({ projectId: "p1", text: " ?! " })).toEqual([]);
		expect(t.refreshed).toEqual([]);
	});

	test("puts a section with all the words before one with some of them", async () => {
		const t = searchPorts();
		t.index.seed("p1", { path: "a.md", title: "Cars", texts: ["A car."] });
		t.index.seed("p1", {
			path: "b.md",
			title: "Pets",
			texts: ["A kitten in a car."],
		});
		t.index.seed("p1", { path: "c.md", title: "Boats", texts: ["A boat."] });
		t.index.seed("p1", { path: "d.md", title: "Bikes", texts: ["A bike."] });
		const hits = await t.search({ projectId: "p1", text: "car kitten" });
		expect(hits.map((h) => h.path)).toEqual(["b.md", "a.md"]);
		expect(t.index.matches).toEqual(['"car" OR "kitten"*']);
	});

	test("says which words a hit holds, and keeps a hit with few of them only in the first 3 places", async () => {
		const t = searchPorts();
		for (const n of [1, 2, 3, 4, 5]) {
			t.index.seed("p1", {
				path: `car${n}.md`,
				title: "Cars",
				texts: ["A car."],
			});
		}
		for (const word of ["boat", "bike", "tram", "train", "plane", "kayak"]) {
			t.index.seed("p1", {
				path: `${word}.md`,
				title: "Other",
				texts: [`A ${word}.`],
			});
		}
		t.index.seed("p1", {
			path: "all.md",
			title: "All",
			texts: ["A car with a kitten and a zebra."],
		});
		const hits = await t.search({ projectId: "p1", text: "car kitten zebra" });
		expect(hits.map((h) => [h.path, h.match, h.words])).toEqual([
			["all.md", "all", ["car", "kitten", "zebra"]],
			["car1.md", "some", ["car"]],
			["car2.md", "some", ["car"]],
		]);
	});

	test("leaves the small words of a question out of the match", async () => {
		const t = searchPorts();
		t.index.seed("p1", { path: "a.md", title: "Cars", texts: ["Park it."] });
		t.index.seed("p1", { path: "b.md", title: "Boats", texts: ["A boat."] });
		t.index.seed("p1", { path: "c.md", title: "Bikes", texts: ["A bike."] });
		await t.search({ projectId: "p1", text: "How do I park the car?" });
		expect(t.index.matches).toEqual(['"park" OR "car?"*']);
		await t.search({ projectId: "p1", text: 'the "how do I" page' });
		expect(t.index.matches.at(-1)).toBe('"how do I" OR "page"*');
		await t.search({ projectId: "p1", text: "how do" });
		expect(t.index.matches.at(-1)).toBe('"how" OR "do"*');
	});

	test("leaves a word that most sections hold out of the match, so the rare words rank", async () => {
		const t = searchPorts();
		t.index.seed("p1", {
			path: "car.md",
			title: "Cars",
			texts: ["When a car."],
		});
		t.index.seed("p1", {
			path: "pet.md",
			title: "Pets",
			texts: ["When a kitten."],
		});
		for (const n of [1, 2, 3, 4, 5, 6, 7, 8]) {
			t.index.seed("p1", {
				path: `n${n}.md`,
				title: "Notes",
				texts: ["When."],
			});
		}
		const hits = await t.search({ projectId: "p1", text: "when car kitten" });
		expect(hits.map((h) => h.path).sort()).toEqual(["car.md", "pet.md"]);
		expect(t.index.matches.at(-1)).toBe('"car" OR "kitten"*');
	});

	test("keeps every word in the match when each one is common", async () => {
		const t = searchPorts();
		t.index.seed("p1", { path: "car.md", title: "Cars", texts: ["A car."] });
		t.index.seed("p1", { path: "pet.md", title: "Pets", texts: ["A kitten."] });
		const hits = await t.search({ projectId: "p1", text: "car kitten" });
		expect(hits.map((h) => h.path).sort()).toEqual(["car.md", "pet.md"]);
		expect(t.index.matches.at(-1)).toBe('"car" OR "kitten"*');
	});

	test("fuses the meaning: a file only the meaning found must reach the model's floor", async () => {
		const t = searchPorts();
		t.meaning.set(fakeMeaning({ floor: 0.5 }));
		t.index.seed("p1", { path: "a.md", title: "Cars", texts: ["A car."] });
		t.index.seed("p1", {
			path: "b.md",
			title: "Vehicles",
			texts: ["An automobile."],
		});
		t.index.seed("p1", { path: "c.md", title: "Pets", texts: ["A kitten."] });
		t.index.setNearest("p1", [
			hit("b.md", 0.9),
			hit("a.md", 0.6),
			hit("c.md", 0.2),
		]);
		const hits = await t.search({ projectId: "p1", text: "car" });
		expect(hits.map((h) => [h.path, h.found])).toEqual([
			["a.md", ["words", "meaning"]],
			["b.md", ["meaning"]],
		]);
		expect(hits[1]?.snippet).toEqual([
			{ text: "An automobile.", match: false },
		]);
	});

	test("ranks sections, not files: a section that both the words and the meaning found comes first, and its file shows it", async () => {
		const t = searchPorts();
		t.meaning.set(fakeMeaning({ floor: 0.5 }));
		t.index.seed("p1", {
			path: "a.md",
			title: "Garage",
			texts: ["A car.", "Park the car at night."],
		});
		t.index.seed("p1", { path: "b.md", title: "Roads", texts: ["A car."] });
		t.index.setNearest("p1", [
			[
				{
					pageContent: "night",
					metadata: { path: "a.md", section_id: "a.md#1" },
				},
				0.9,
			],
		]);
		const hits = await t.search({ projectId: "p1", text: "car" });
		expect(hits.map((h) => [h.path, h.line, h.text])).toEqual([
			["a.md", 2, "Park the car at night."],
			["b.md", 1, "A car."],
		]);
	});

	test("a file shows a second section when it is among the first sections found", async () => {
		const t = searchPorts();
		t.index.seed("p1", {
			path: "a.md",
			title: "Garage",
			texts: ["A car.", "A fast car.", "A slow car."],
		});
		const [hit] = await t.search({ projectId: "p1", text: "car" });
		expect(hit?.line).toBe(1);
		expect(hit?.also.map((spot) => [spot.line, spot.text])).toEqual([
			[2, "A fast car."],
		]);
	});

	test("folds a near-copy into one hit: the newer file leads and names the other", async () => {
		const t = searchPorts();
		const rules =
			"Each week the team walks the six sites on the north quay and reads the water level by eye. A gap of more than 3 centimetres goes in the fault list.";
		t.index.seed("p1", {
			path: "reports/week-19.md",
			title: "Week 19",
			texts: [rules, "The gull nest on the quay is still there."],
		});
		t.index.seed("p1", {
			path: "reports/week-20.md",
			title: "Week 20",
			texts: [rules.replace("six sites", "seven sites")],
		});
		t.index.seed("p1", {
			path: "rules.md",
			title: "Rules",
			texts: ["A fault on the quay stays open for two readings."],
		});
		const hits = await t.search({ projectId: "p1", text: "quay" });
		expect(hits.map((hit) => [hit.path, hit.line, hit.also])).toEqual([
			[
				"reports/week-20.md",
				1,
				[
					{
						section: null,
						line: 1,
						page: null,
						snippet: [],
						text: "",
						copy: { path: "reports/week-19.md", why: "older" },
					},
				],
			],
			["rules.md", 1, []],
		]);
	});

	test("two versions of one file are one hit, also when their best sections differ: the newer leads and names the older", async () => {
		const t = searchPorts();
		t.index.seed("p1", {
			path: "lab/pole-manual-v1.md",
			title: "Pole manual",
			texts: [PLACE, "Fix the pole with four M10 bolts.", PAINT],
		});
		t.index.seed("p1", {
			path: "lab/pole-manual-v2.md",
			title: "Pole manual",
			texts: [PLACE, PAINT, "Each bracket takes four M12 bolts now."],
		});
		const hits = await t.search({ projectId: "p1", text: "bolts" });
		expect(hits.map((hit) => [hit.path, hit.line, hit.text])).toEqual([
			["lab/pole-manual-v2.md", 3, "Each bracket takes four M12 bolts now."],
		]);
		expect(hits[0]?.also.map((spot) => [spot.line, spot.copy])).toEqual([
			[2, { path: "lab/pole-manual-v1.md", why: "older" }],
		]);
	});

	test("the older version stays a hit when only it holds a section that matches the question", async () => {
		const t = searchPorts();
		t.index.seed("p1", {
			path: "lab/pole-manual-v1.md",
			title: "Pole manual",
			texts: [
				PLACE,
				"Fix the pole with four M10 bolts.",
				"An oak pole lasts six years before the worm gets in.",
				PAINT,
			],
		});
		t.index.seed("p1", {
			path: "lab/pole-manual-v2.md",
			title: "Pole manual",
			texts: [PLACE, PAINT, "The pole hangs on four M12 bolts now."],
		});
		const hits = await t.search({ projectId: "p1", text: "pole oak worm" });
		expect(hits[0]?.path).toBe("lab/pole-manual-v1.md");
		expect(hits[0]?.line).toBe(3);
		expect(hits.flatMap((hit) => hit.also.filter((spot) => spot.copy))).toEqual(
			[],
		);
	});

	test("two files that share a block of text and are not versions stay two hits", async () => {
		const t = searchPorts();
		const use =
			"Read the card before you walk to the site. Check each point on the spot and tick it on the weekly sheet. Tell the field lead when a point is no longer true.";
		t.index.seed("p1", {
			path: "cards/n1.md",
			title: "Card N1",
			texts: [
				`The pipe of N1 hangs at the foot of the crane, left of ladder 1, and the photo spot is the brass nail in the third stone. ${use}`,
			],
		});
		t.index.seed("p1", {
			path: "cards/l2.md",
			title: "Card L2",
			texts: [
				`The pipe of L2 hangs outside the old lock on the dolphin, so take the long ladder and a second person with you. ${use}`,
			],
		});
		const hits = await t.search({ projectId: "p1", text: "pipe" });
		expect(hits.map((hit) => [hit.path, hit.also])).toEqual([
			["cards/l2.md", []],
			["cards/n1.md", []],
		]);
	});

	test("a match in only the title shows the start of the file", async () => {
		const t = searchPorts();
		t.index.seed("p1", {
			path: "a.md",
			title: "Garage",
			texts: ["Open at nine.", "Closed on Sunday."],
		});
		const [hit] = await t.search({ projectId: "p1", text: "garage" });
		expect(hit).toMatchObject({
			line: 1,
			text: "Open at nine.",
			snippet: [{ text: "Open at nine.", match: false }],
		});
	});

	test("the words weigh more than the meaning: the first section by words stays above the first by meaning", async () => {
		const t = searchPorts();
		t.meaning.set(fakeMeaning({ floor: 0.5 }));
		t.index.seed("p1", { path: "a.md", title: "Cars", texts: ["A car."] });
		t.index.seed("p1", {
			path: "b.md",
			title: "Vehicles",
			texts: ["An automobile."],
		});
		t.index.setNearest("p1", [hit("b.md", 0.9), hit("a.md", 0.6)]);
		const hits = await t.search({ projectId: "p1", text: "car" });
		expect(hits.map((h) => h.path)).toEqual(["a.md", "b.md"]);
	});

	test("finds by words only when the setting is off, or the mode says so", async () => {
		const t = searchPorts(false);
		t.meaning.set(fakeMeaning());
		t.index.seed("p1", {
			path: "b.md",
			title: "Vehicles",
			texts: ["An automobile."],
		});
		t.index.setNearest("p1", [hit("b.md", 0.9)]);
		expect(await t.search({ projectId: "p1", text: "car" })).toEqual([]);
		const on = searchPorts(true);
		on.meaning.set(fakeMeaning());
		on.index.seed("p1", {
			path: "b.md",
			title: "Vehicles",
			texts: ["An automobile."],
		});
		on.index.setNearest("p1", [hit("b.md", 0.9)]);
		expect(
			await on.search({ projectId: "p1", text: "car", mode: "words" }),
		).toEqual([]);
		expect(
			(await on.search({ projectId: "p1", text: "car", mode: "meaning" })).map(
				(h) => h.path,
			),
		).toEqual(["b.md"]);
	});

	test("finds by words when the query's vector does not come, and says so once", async () => {
		const t = searchPorts();
		t.meaning.set(
			fakeMeaning({
				embeddings: {
					embedDocuments: async () => [],
					embedQuery: async () => {
						throw new Error("Ollama stopped.");
					},
				},
			}),
		);
		t.index.seed("p1", { path: "a.md", title: "Cars", texts: ["A car."] });
		t.index.setNearest("p1", [hit("a.md", 0.9)]);
		const warned = spyOn(console, "warn").mockImplementation(() => {});
		try {
			const hits = await t.search({ projectId: "p1", text: "car" });
			expect(hits.map((h) => h.found)).toEqual([["words"]]);
			await t.search({ projectId: "p1", text: "car" });
			expect(warned).toHaveBeenCalledTimes(1);
			expect(t.queries.failed).toBe(true);
		} finally {
			warned.mockRestore();
		}
	});

	test("with folders, gives only the files in them", async () => {
		const t = searchPorts();
		t.index.seed("p1", { path: "a/one.md", title: "One", texts: ["A car."] });
		t.index.seed("p1", { path: "b/two.md", title: "Two", texts: ["A car."] });
		const hits = await t.search({
			projectId: "p1",
			text: "car",
			folders: ["b"],
		});
		expect(hits.map((h) => h.path)).toEqual(["b/two.md"]);
	});
});
