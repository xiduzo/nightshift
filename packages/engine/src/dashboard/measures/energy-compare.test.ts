import { describe, expect, test } from "bun:test";
import {
	cleanerCount,
	costlyLimit,
	energyPosition,
	leafOf,
	shareOf,
	usualEnergy,
} from "./domain/energy-compare";

const usual = (median: number, count = 5) => ({
	min: median / 2,
	q1: median,
	median,
	q3: median,
	max: median * 2,
	count,
});

describe("the position of a run against the usual run", () => {
	test("within 20% of the usual run is typical", () => {
		expect(energyPosition(2.3, usual(2))).toEqual({ kind: "typical" });
		expect(energyPosition(1.6, usual(2))).toEqual({ kind: "typical" });
	});

	test("outside that, it says how far, and marks only 50% or more above", () => {
		expect(energyPosition(2.76, usual(2))).toEqual({
			kind: "above",
			percent: 38,
			marked: false,
		});
		expect(energyPosition(3, usual(2))).toEqual({
			kind: "above",
			percent: 50,
			marked: true,
		});
		expect(energyPosition(1, usual(2))).toEqual({
			kind: "below",
			percent: 50,
			marked: false,
		});
	});

	test("a flow needs 5 finished runs with a known energy", () => {
		expect(energyPosition(4, usual(2, 4))).toBeNull();
		expect(energyPosition(4, null)).toBeNull();
	});
});

test("a run with an energy that is not known leaves the usual run as it is", () => {
	expect(usualEnergy([1, null, 3, undefined])).toMatchObject({
		median: 2,
		count: 2,
	});
	expect(usualEnergy([null])).toBeNull();
});

test("a run is costly above twice the usual run, from 5 runs", () => {
	expect(costlyLimit(usual(2))).toBe(4);
	expect(costlyLimit(usual(2, 4))).toBeNull();
});

test("a share is a whole percent of a known total", () => {
	expect(shareOf(1, 3)).toBe(33);
	expect(shareOf(null, 3)).toBeNull();
	expect(shareOf(1, 0)).toBeNull();
});

test("the cleaner hours count only the runs with a known hour", () => {
	expect(cleanerCount([true, false, null, undefined, true])).toEqual({
		in: 2,
		of: 3,
	});
	expect(cleanerCount([null])).toBeNull();
});

describe("a leaf for another profile", () => {
	const now = { runs: 5, good: 4, usualWh: 3 };

	test("it used less energy and did as well, in 5 runs of each", () => {
		expect(leafOf({ runs: 5, good: 5, usualWh: 1 }, now)).toEqual({
			saves: 67,
			good: 5,
			runs: 5,
		});
	});

	test("no leaf with fewer runs, a worse outcome or no saving", () => {
		expect(leafOf({ runs: 4, good: 4, usualWh: 1 }, now)).toBeNull();
		expect(leafOf({ runs: 5, good: 3, usualWh: 1 }, now)).toBeNull();
		expect(leafOf({ runs: 5, good: 5, usualWh: 3 }, now)).toBeNull();
		expect(
			leafOf({ runs: 5, good: 5, usualWh: 1 }, { ...now, runs: 4 }),
		).toBeNull();
	});
});
