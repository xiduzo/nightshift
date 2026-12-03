import { expect, test } from "bun:test";
import { energyPosition } from "./domain/energy-position";

const usual = (median: number, count = 5) => ({
	min: median / 2,
	q1: median,
	median,
	q3: median,
	max: median * 2,
	count,
});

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
