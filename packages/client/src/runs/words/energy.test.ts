import { describe, expect, test } from "bun:test";
import {
	cleanerShareWords,
	comparisonNeeds,
	energyChange,
	energyCompared,
	energyLead,
	lastRunEnergy,
	leafSentence,
	leafShort,
	measuredWords,
	usualRangeHint,
	usualRangeNeeds,
	usualRangeWords,
	usualRunEnergy,
} from "./energy";

const above = { kind: "above", percent: 38, marked: false } as const;
const below = { kind: "below", percent: 12, marked: false } as const;
const typical = { kind: "typical" } as const;

describe("a comparison of energy", () => {
	test("leads with typical, or how far above or below, never the raw kind", () => {
		expect(energyLead({ wh: 2, position: typical })).toBe("Typical");
		expect(energyLead({ wh: 2, position: above })).toBe("38% more");
		expect(energyLead({ wh: 2, position: below })).toBe("12% less");
		expect(energyLead({ wh: 12, position: null })).toBe("≈ 12 Wh");
	});

	test("a run says typical energy or how much more or less energy", () => {
		expect(energyCompared(typical)).toBe("typical energy");
		expect(energyCompared(above)).toBe("38% more energy");
		expect(energyCompared(null)).toBeNull();
	});

	test("before and after says about the same within the band", () => {
		expect(energyChange(typical)).toBe("About the same");
		expect(energyChange(below)).toBe("12% less");
	});

	test("the last run of a flow, in one sentence", () => {
		expect(lastRunEnergy({ wh: 2, position: typical })).toBe(
			"The last run used a typical amount of energy.",
		);
		expect(lastRunEnergy({ wh: 2, position: above })).toBe(
			"The last run used 38% more energy than a typical run.",
		);
		expect(lastRunEnergy({ wh: 1.2, position: null })).toBe(
			"The last run used ≈ 1.2 Wh.",
		);
	});
});

describe("the usual run", () => {
	test("names its energy and the runs it comes from", () => {
		expect(usualRunEnergy({ usual: 1.5, runs: 6 })).toBe(
			"A usual run of this flow uses ≈ 1.5 Wh, from 6 finished runs.",
		);
		expect(usualRunEnergy({ usual: null, runs: 0 })).toBeNull();
	});

	test("a comparison names the runs it needs, from the engine", () => {
		expect(comparisonNeeds({ position: null, runs: 2, needs: 5 })).toBe(
			"A comparison needs 5 finished runs of this flow. 2 runs so far.",
		);
		expect(comparisonNeeds({ position: null, runs: 1, needs: 7 })).toBe(
			"A comparison needs 7 finished runs of this flow. 1 run so far.",
		);
		expect(
			comparisonNeeds({ position: typical, runs: 6, needs: 5 }),
		).toBeNull();
	});
});

test("a period sits in its usual range", () => {
	expect(usualRangeWords({ place: "above" })).toBe("above your usual range");
	expect(
		usualRangeHint({ low: 10, high: 20, periods: 3, place: "within" }, 7),
	).toBe("Your usual range is ≈ 10 Wh to 20 Wh, from the 3 weeks before.");
});

test("a share of runs in cleaner hours", () => {
	expect(cleanerShareWords({ in: 2, of: 3 })).toBe("67% in cleaner hours");
});

test("a leaf says what it saves and how the profile did", () => {
	const leaf = { saves: 66, good: 9, runs: 10 };
	expect(leafShort(leaf)).toBe("leaf, ≈ 66% less energy");
	expect(leafSentence("sonnet", leaf)).toBe(
		"Leaf: sonnet used ≈ 66% less energy on this step, and did well in 9 of 10 runs.",
	);
});

describe("the energy of several runs", () => {
	test("says how much a computer measured, and only when it measured some", () => {
		expect(measuredWords(10, 0)).toBeNull();
		expect(measuredWords(10, 10)).toBe(
			"All 10 Wh was measured on your computers.",
		);
		expect(measuredWords(10, 4)).toBe(
			"Of that, 4.0 Wh was measured on your computers. The rest is an estimate of the models.",
		);
	});

	test("a usual range says how many earlier periods it needs, until it has them", () => {
		const usual = { low: 1, high: 3, periods: 2, place: "within" } as const;
		expect(usualRangeNeeds({ wh: 4, usual: null, usualNeeds: 2 })).toBe(
			"A usual range needs runs in 2 earlier periods.",
		);
		expect(usualRangeNeeds({ wh: 4, usual, usualNeeds: 2 })).toBeNull();
		expect(
			usualRangeNeeds({ wh: null, usual: null, usualNeeds: 2 }),
		).toBeNull();
	});
});
