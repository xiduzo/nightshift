import { describe, expect, test } from "bun:test";
import type { TranscriptEntry, WorktreeChangesEvent } from "../types";
import {
	applyStepChanges,
	lastWorktreeChanges,
	linesLabel,
	type StepChanges,
	stepChangedFiles,
	stepChangeTotals,
} from "./step-changes";

const changes = (
	files: WorktreeChangesEvent["files"],
	extra: Partial<WorktreeChangesEvent> = {},
): WorktreeChangesEvent => ({
	type: "worktree-changes",
	from: "a",
	to: "b",
	files,
	...extra,
});

const file = (path: string, added: number, removed: number) =>
	({ path, status: "modified", added, removed }) as const;

let seq = 0;
const entry = (
	stepId: string,
	event: TranscriptEntry["event"],
): TranscriptEntry => ({
	seq: seq++,
	stepId,
	sessionId: null,
	at: 0,
	event,
});

describe("what a step changed", () => {
	test("the last worktree-changes of a step counts", () => {
		const first = changes([file("a.ts", 1, 0)]);
		const last = changes([file("a.ts", 3, 1)]);
		expect(
			lastWorktreeChanges([
				entry("s1", first),
				entry("s1", last),
				entry("s1", { type: "worktree-snapshot", tree: "t" }),
			]),
		).toBe(last);
		expect(
			lastWorktreeChanges([
				entry("s1", { type: "worktree-snapshot", tree: "t" }),
			]),
		).toBeUndefined();
	});

	test("entries lay over the changes of each step", () => {
		const empty: StepChanges = new Map();
		const one = changes([file("a.ts", 1, 0)]);
		const two = changes([file("b.ts", 2, 2)]);
		const kept = applyStepChanges(empty, [entry("s1", one), entry("s2", two)]);
		expect([...kept.keys()]).toEqual(["s1", "s2"]);
		const newer = changes([file("a.ts", 5, 0)]);
		const next = applyStepChanges(kept, [entry("s1", newer)]);
		expect(next.get("s1")).toBe(newer);
		expect(kept.get("s1")).toBe(one);
		const same = applyStepChanges(next, [
			entry("s1", { type: "worktree-snapshot", tree: "t" }),
		]);
		expect(same).toBe(next);
	});
});

describe("the changed files of a run, per step", () => {
	const kept: StepChanges = new Map([
		["s2", changes([file("b.ts", 2, 2), file("a.ts", 1, 1)])],
		["s1", changes([file("a.ts", 10, 3)], { overlapped: true })],
		["s3", changes([])],
		["s4", changes([], { omitted: 4 })],
	]);

	test("steps in run order, with their files and lines, nothing-changed steps left out", () => {
		const groups = stepChangedFiles(kept, ["s1", "s2", "s3", "s4", "s5"]);
		expect(groups.map((group) => group.stepId)).toEqual(["s1", "s2", "s4"]);
		expect(groups[0]).toMatchObject({ overlapped: true, omitted: 0 });
		expect(groups[1]?.files.map((f) => [f.path, f.status, f.lines])).toEqual([
			["a.ts", "edited", { added: 1, removed: 1 }],
			["b.ts", "edited", { added: 2, removed: 2 }],
		]);
		expect(groups[2]).toMatchObject({ files: [], omitted: 4 });
	});

	test("totals count each file once, add the ones left out and all lines", () => {
		expect(stepChangeTotals(kept, ["s1", "s2", "s3", "s4", "s5"])).toEqual({
			files: 6,
			added: 13,
			removed: 6,
		});
		expect(stepChangeTotals(kept, ["s3", "s5"])).toEqual({
			files: 0,
			added: 0,
			removed: 0,
		});
	});

	test("totals match the files the step lists show", () => {
		let state = 7;
		const next = (n: number) => {
			state = (state * 48271) % 2147483647;
			return state % n;
		};
		for (let round = 0; round < 50; round++) {
			const ids = Array.from({ length: 1 + next(12) }, (_, i) => `s${i}`);
			const random: StepChanges = new Map(
				ids
					.filter(() => next(4) > 0)
					.map((id) => [
						id,
						changes(
							Array.from({ length: next(30) }, () =>
								file(`src/f${next(40)}.ts`, next(50), next(50)),
							),
							next(3) === 0 ? { omitted: next(5) } : {},
						),
					]),
			);
			const groups = stepChangedFiles(random, ids);
			const files = groups.flatMap((group) => group.files);
			expect(stepChangeTotals(random, ids)).toEqual({
				files:
					new Set(files.map((f) => f.path)).size +
					groups.reduce((sum, group) => sum + group.omitted, 0),
				added: files.reduce((sum, f) => sum + (f.lines?.added ?? 0), 0),
				removed: files.reduce((sum, f) => sum + (f.lines?.removed ?? 0), 0),
			});
		}
	});

	test("lines read +added −removed", () => {
		expect(linesLabel({ added: 12, removed: 3 })).toBe("+12 −3");
		expect(linesLabel(undefined)).toBeNull();
	});
});
