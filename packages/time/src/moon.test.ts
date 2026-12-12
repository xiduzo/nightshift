import { describe, expect, test } from "bun:test";

import { parseInstant } from "./clock";
import { moonPhase, moonSettle } from "./moon";

describe("the logo shows the phase of the moon", () => {
	test.each([
		["2024-01-11T11:57:00Z", 0],
		["2024-01-14T20:00:00Z", 1],
		["2024-01-18T03:53:00Z", 2],
		["2024-01-25T17:54:00Z", 4],
		["2024-02-02T23:18:00Z", 6],
		["2024-04-23T23:49:00Z", 4],
		["2026-11-24T14:53:00Z", 4],
	] as const)("at %s the phase is %d", (at, phase) => {
		expect(moonPhase(parseInstant(at))).toBe(phase);
	});
});

describe("on start the moon turns once and settles on its phase", () => {
	test("it passes every phase in order and ends on the current one", () => {
		expect(moonSettle(5).map((frame) => frame.phase)).toEqual([
			6, 7, 0, 1, 2, 3, 4, 5,
		]);
	});

	test("it starts at once and slows down before it settles", () => {
		const times = moonSettle(0).map((frame) => frame.at);
		expect(times[0]).toBe(0);
		const gaps = times.slice(1).map((at, i) => at - (times[i] ?? 0));
		expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
		expect(times.at(-1)).toBeLessThanOrEqual(1500);
	});
});
