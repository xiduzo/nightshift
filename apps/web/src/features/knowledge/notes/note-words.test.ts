import { describe, expect, test } from "bun:test";
import type { NoteScope } from "@nightshift/client";
import type { Flow, ProjectFlowMap } from "@nightshift/flows";

import {
	doubtLine,
	effectLine,
	givenLine,
	keptByLine,
	keptChangeLine,
	limitLine,
	noteGroups,
	progressLine,
	recordLine,
	retiredLine,
	retireReason,
} from "./note-words";

const flows: ProjectFlowMap = {
	nightly: {
		nodes: [{ id: "write", type: "agent", label: "Write the report" }],
	} as unknown as Flow,
};

describe("the words of a note", () => {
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

	test("give a doubt one sentence, only where a person still acts on it", () => {
		const gone: NoteScope = { kind: "flow", flow: "old" };
		const told = { scope: gone, origin: "told" as const };
		const learned = { scope: gone, origin: "learned" as const };
		expect(doubtLine({ ...told, doubt: null }, flows, "auto")).toBeNull();
		expect(doubtLine({ ...told, doubt: "stranded" }, flows, "auto")).toBe(
			"The flow old no longer exists. Move it or retire it.",
		);
		expect(doubtLine({ ...told, doubt: "stranded" }, undefined, "auto")).toBe(
			"Its flow or its step no longer exists. Move it or retire it.",
		);
		expect(doubtLine({ ...told, doubt: "left-out" }, flows, "auto")).toBe(
			"Other notes took its place every time in the last 30 days.",
		);
		expect(
			doubtLine({ ...learned, doubt: "unused" }, flows, "auto"),
		).toBeNull();
		expect(doubtLine({ ...learned, doubt: "unused" }, flows, "ask")).toBe(
			"No step ran where this note applies in the last 30 days.",
		);
	});

	test("say what the reports of steps said, and nothing when they said nothing", () => {
		expect(recordLine({ helped: 3, wrong: 1, seenAgain: 2 })).toBe(
			"Helped 3 times · Reported wrong 1 time · Learned again 2 times",
		);
		expect(recordLine({ helped: 0, wrong: 0, seenAgain: 1 })).toBe(
			"Learned again 1 time",
		);
		expect(recordLine({ helped: 0, wrong: 0, seenAgain: 0 })).toBe("");
	});

	test("say how far a trial is, in runs and in days", () => {
		expect(
			progressLine({ runs: 3, runsNeeded: 5, days: 1, daysNeeded: 2 }),
		).toBe("3 of 5 runs · 1 of 2 days");
	});

	test("say why Night Shift kept a note, or that it asks about it", () => {
		const change = (
			kind: "trial-started" | "kept" | "waits" | "restored",
			reason:
				| "helped"
				| "not-worse"
				| "few-runs"
				| "wrong-reports"
				| "rule-corrected"
				| null,
		) => ({ change: kind, reason, at: 1, runId: null });
		expect(keptChangeLine(null)).toBeNull();
		expect(keptChangeLine(change("trial-started", null))).toBeNull();
		expect(keptChangeLine(change("kept", "helped"))).toBe(
			"Night Shift kept it after its trial. Steps said that it helped.",
		);
		expect(keptChangeLine(change("kept", "not-worse"))).toBe(
			"Night Shift kept it after its trial. Runs were not worse with it.",
		);
		expect(keptChangeLine(change("kept", "few-runs"))).toBe(
			"Night Shift kept it after its trial. Too few runs to compare.",
		);
		expect(keptChangeLine(change("restored", "rule-corrected"))).toBe(
			"Night Shift restored it. A rule retired it too early.",
		);
		expect(keptChangeLine(change("waits", "wrong-reports"))).toBe(
			"Steps reported it wrong. Night Shift asks you about it on the Knowledge page.",
		);
	});

	test("say why a rule retired a note, in one sentence", () => {
		expect(retireReason("wrong-reports")).toBe("Steps reported it wrong.");
		expect(retireReason("runs-worse")).toBe("Runs were worse with it.");
		expect(retireReason("not-helped")).toBe("No step said that it helped.");
		expect(retireReason("replaced")).toBe("A newer note took its place.");
		expect(retireReason("stranded")).toBe("Its flow or its step is gone.");
		expect(retireReason("same-note")).toBe("Another note says the same.");
		expect(retireReason("not-worse")).toBeNull();
		expect(retireReason(null)).toBeNull();
	});

	test("say who retired a note and why", () => {
		expect(
			retiredLine({
				retiredBy: "Ben",
				retiredDay: "2026-11-29",
				replaced: true,
				reason: null,
			}),
		).toBe("Retired by Ben on 2026-11-29 · A newer note took its place.");
		expect(
			retiredLine({
				retiredBy: "Night Shift",
				retiredDay: "2026-11-30",
				replaced: false,
				reason: "Steps reported it wrong.",
			}),
		).toBe("Retired by Night Shift on 2026-11-30 · Steps reported it wrong.");
		expect(
			retiredLine({
				retiredBy: null,
				retiredDay: null,
				replaced: false,
				reason: null,
			}),
		).toBe("Retired");
	});
});

describe("the notes by where they apply", () => {
	test("start with the whole project, then each flow before its steps", () => {
		const note = (id: string, scope: NoteScope) => ({ id, scope });
		const groups = noteGroups(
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
