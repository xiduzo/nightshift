import { describe, expect, test } from "bun:test";
import type { NoteScope } from "@nightshift/client";
import type { Flow, ProjectFlowMap } from "@nightshift/flows";

import {
	doubtWords,
	effectLine,
	givenLine,
	keptByLine,
	keptGroups,
	limitLine,
	retiredLine,
} from "./kept-words";

const flows: ProjectFlowMap = {
	nightly: {
		nodes: [{ id: "write", type: "agent", label: "Write the report" }],
	} as unknown as Flow,
};

describe("the words of a kept note", () => {
	test("state the limit of notes for a step once", () => {
		expect(limitLine(12)).toBe(
			"Agents get these notes before each step: at most 12. The notes for the step come first, then the notes that helped.",
		);
	});

	test("say who kept or told it and when, with what its file says", () => {
		expect(keptByLine({ by: "Ada", how: "told", day: "2026-11-16" })).toBe(
			"Told by Ada on 2026-11-16",
		);
		expect(keptByLine({ by: "Ben", how: "kept", day: null })).toBe(
			"Kept by Ben",
		);
		expect(keptByLine({ by: null, how: null, day: "2026-11-16" })).toBe(
			"Kept on 2026-11-16",
		);
		expect(keptByLine({ by: null, how: null, day: null })).toBe("");
	});

	test("say how many runs of a flow finished since the note and before, and no verdict", () => {
		const effect = (
			verdict: "better" | "worse" | "few",
			after: [number, number],
			before: [number, number],
		) =>
			({
				flow: "nightly",
				verdict,
				after: { runs: after[1], finished: after[0] },
				before: { runs: before[1], finished: before[0] },
			}) as Parameters<typeof effectLine>[0];
		expect(effectLine(effect("better", [8, 10], [5, 10]))).toBe(
			"nightly: 8 of 10 runs finished since this note. Before: 5 of 10.",
		);
		expect(effectLine(effect("worse", [2, 10], [9, 10]))).toBe(
			"nightly: 2 of 10 runs finished since this note. Before: 9 of 10.",
		);
		expect(effectLine(effect("few", [2, 2], [5, 10]))).toBe(
			"nightly: too few runs to compare. 2 since this note, 10 before.",
		);
	});

	test("say how many steps got it, and leave that to the doubt when none did", () => {
		expect(givenLine({ given: 1, doubt: null })).toBe(
			"1 step got it in the last 30 days",
		);
		expect(givenLine({ given: 14, doubt: "stranded" })).toBe(
			"14 steps got it in the last 30 days",
		);
		expect(givenLine({ given: 0, doubt: null })).toBe(
			"No step got it in the last 30 days",
		);
		expect(givenLine({ given: 0, doubt: "unused" })).toBe("");
	});

	test("give each doubt one sentence, and say what to do with a note that reaches no step", () => {
		const gone: NoteScope = { kind: "flow", flow: "old" };
		expect(doubtWords({ doubt: null, scope: gone }, flows)).toBeNull();
		expect(doubtWords({ doubt: "stranded", scope: gone }, flows)).toEqual({
			badge: "Reaches no step",
			reason: "The flow old no longer exists. Move it or retire it.",
		});
		expect(
			doubtWords({ doubt: "stranded", scope: gone }, undefined)?.reason,
		).toBe("Its flow or its step no longer exists. Move it or retire it.");
		expect(doubtWords({ doubt: "left-out", scope: gone }, flows)?.badge).toBe(
			"Left out",
		);
		expect(doubtWords({ doubt: "unused", scope: gone }, flows)?.badge).toBe(
			"Not used",
		);
	});

	test("say who retired a note, and that a newer note took its place", () => {
		expect(
			retiredLine({
				retiredBy: "Ben",
				retiredDay: "2026-11-29",
				replaced: true,
			}),
		).toBe("Retired by Ben on 2026-11-29 · A newer note took its place");
		expect(
			retiredLine({ retiredBy: null, retiredDay: null, replaced: false }),
		).toBe("Retired");
	});
});

describe("the kept notes by where they apply", () => {
	test("start with the whole project, then each flow before its steps", () => {
		const note = (id: string, scope: NoteScope) => ({ id, scope });
		const groups = keptGroups(
			[
				note("a", { kind: "node", flow: "nightly", node: "write" }),
				note("b", { kind: "flow", flow: "nightly" }),
				note("c", { kind: "project" }),
				note("d", { kind: "flow", flow: "import" }),
				note("e", { kind: "project" }),
			],
			flows,
		);
		expect(
			groups.map((group) => [group.title, group.notes.map((n) => n.id)]),
		).toEqual([
			["The whole project", ["c", "e"]],
			["The flow import", ["d"]],
			["The flow nightly", ["b"]],
			["The step Write the report in nightly", ["a"]],
		]);
	});
});
