import { describe, expect, test } from "bun:test";
import { useLine } from "./use-words";

const DAY = 24 * 60 * 60 * 1000;
const NOW = 200 * DAY;
const use = (searches: number, reads: number, byFile: number) => ({
	since: NOW - 90 * DAY,
	ways: { searches, reads, byFile },
});

describe("the line that says how agents used the files", () => {
	test("counts each way in one sentence", () => {
		expect(useLine(use(10, 5, 21), NOW)).toBe(
			"In 90 days, agents searched 10 times, read 5 files and looked in the folder 21 times.",
		);
		expect(useLine(use(1, 1, 1), NOW)).toBe(
			"In 90 days, agents searched 1 time, read 1 file and looked in the folder 1 time.",
		);
		expect(useLine(use(0, 0, 3), NOW)).toBe(
			"In 90 days, agents searched 0 times, read 0 files and looked in the folder 3 times.",
		);
	});

	test("says nothing when no agent used them, or before the counts are here", () => {
		expect(useLine(use(0, 0, 0), NOW)).toBeNull();
		expect(useLine(undefined, NOW)).toBeNull();
	});
});
