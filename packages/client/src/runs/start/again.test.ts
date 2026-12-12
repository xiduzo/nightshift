import { describe, expect, test } from "bun:test";

import { startAgainLine, startedAgainAs, startsAgain } from "./again";

const ended = {
	status: "failed",
	flowName: "night",
	walker: { thisDevice: true },
} as Parameters<typeof startsAgain>[0];

describe("the start again action", () => {
	test("is for a run of a saved flow that failed, was stopped or was interrupted on this computer", () => {
		expect(startsAgain(ended)).toBe(true);
		expect(startsAgain({ ...ended, status: "stopped" })).toBe(true);
		expect(startsAgain({ ...ended, status: "interrupted" })).toBe(true);
		expect(startsAgain({ ...ended, status: "finished" })).toBe(false);
		expect(startsAgain({ ...ended, status: "running" })).toBe(false);
		expect(startsAgain({ ...ended, flowName: null })).toBe(false);
		expect(startsAgain({ ...ended, test: { pinned: [], skipped: [] } })).toBe(
			false,
		);
		expect(
			startsAgain({
				...ended,
				walker: { ...ended.walker, thisDevice: false },
			}),
		).toBe(false);
	});

	test("says how many steps the new run keeps and where it goes on", () => {
		const why = '"Review" is not the same in the newest flow.';
		expect(startAgainLine({ kept: 4, resumesAt: ["Review"], why })).toBe(
			'The new run keeps 4 finished steps and goes on at "Review".',
		);
		expect(startAgainLine({ kept: 1, resumesAt: ["Left", "Right"], why })).toBe(
			'The new run keeps 1 finished step and goes on at "Left" and "Right".',
		);
		expect(startAgainLine({ kept: 2, resumesAt: [], why })).toBe(
			"The new run keeps all 2 finished steps and runs no step again.",
		);
	});

	test("a run knows the newest run that started again from it", () => {
		const from = (runId: string) => ({ runId, endedAt: 1, steps: [] });
		const runs = [
			{ id: "other", createdAt: 9 },
			{ id: "second", createdAt: 7, keptFrom: from("run-1") },
			{ id: "first", createdAt: 5, keptFrom: from("run-1") },
			{ id: "elsewhere", createdAt: 8, keptFrom: from("run-2") },
		];
		expect(startedAgainAs("run-1", runs)?.id).toBe("second");
		expect(startedAgainAs("run-3", runs)).toBeNull();
	});

	test("says why the new run keeps no step", () => {
		expect(
			startAgainLine({
				kept: 0,
				resumesAt: ["Plan"],
				why: "The variables of the flow changed.",
			}),
		).toBe(
			'The new run keeps no step and starts at "Plan". The variables of the flow changed.',
		);
	});
});
