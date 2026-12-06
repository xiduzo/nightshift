import { describe, expect, test } from "bun:test";
import {
	COMPACT_FLOOR_BYTES,
	type HistoryRun,
	mostlyFree,
	ORPHAN_FILES_DAYS,
	orphanFiles,
	retentionDays,
	runsPastRetention,
} from "./retention";

const DAY_MS = 24 * 60 * 60_000;
const NOW = 1_000 * DAY_MS;

const ended = (
	id: string,
	daysAgo: number,
	more: Partial<HistoryRun> = {},
): HistoryRun => ({
	id,
	flow: "project-1\nnightly",
	createdAt: NOW - daysAgo * DAY_MS - 1,
	endedAt: NOW - daysAgo * DAY_MS,
	holdsWalkerTail: false,
	...more,
});

describe("retentionDays", () => {
	test("is twice the longest range a view offers", () => {
		expect(retentionDays([7, 30, 120])).toBe(240);
	});

	test("is never below 180 days", () => {
		expect(retentionDays([7, 30])).toBe(180);
		expect(retentionDays([])).toBe(180);
	});
});

describe("runsPastRetention", () => {
	const rule = { now: NOW, days: 180, keepPerFlow: 2 };

	test("keeps the newest runs of each flow, whatever their age", () => {
		const runs = [
			ended("a1", 300),
			ended("a2", 400),
			ended("a3", 500),
			ended("b1", 600, { flow: "project-1\nweekly" }),
		];
		expect(runsPastRetention(runs, rule)).toEqual(["a3"]);
	});

	test("keeps a run younger than the window", () => {
		const runs = [ended("a1", 10), ended("a2", 20), ended("a3", 179)];
		expect(runsPastRetention(runs, rule)).toEqual([]);
	});

	test("keeps a run that did not end, and a run that holds the last event of a walker", () => {
		const runs = [
			ended("a1", 300),
			ended("a2", 400),
			ended("open", 500, { endedAt: null }),
			ended("tail", 600, { holdsWalkerTail: true }),
		];
		expect(runsPastRetention(runs, rule)).toEqual([]);
	});
});

describe("orphanFiles", () => {
	test("are the files of a run Night Shift no longer knows, once they rest a while", () => {
		const files = [
			{ runId: "known", changedAt: 0 },
			{ runId: "gone", changedAt: 0 },
			{ runId: "fresh", changedAt: NOW - (ORPHAN_FILES_DAYS * DAY_MS) / 2 },
		];
		expect(orphanFiles(files, new Set(["known"]), NOW)).toEqual(["gone"]);
	});
});

describe("mostlyFree", () => {
	const MIB = 1024 * 1024;
	test("is true when more than half of a file is free, and at least the floor", () => {
		expect(mostlyFree({ size: 600 * MIB, free: 400 * MIB })).toBe(true);
		expect(mostlyFree({ size: 600 * MIB, free: 200 * MIB })).toBe(false);
		expect(mostlyFree({ size: 40 * MIB, free: 30 * MIB })).toBe(false);
		expect(
			mostlyFree({
				size: 2 * COMPACT_FLOOR_BYTES - 1,
				free: COMPACT_FLOOR_BYTES,
			}),
		).toBe(true);
	});
});
