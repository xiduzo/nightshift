import { describe, expect, test } from "bun:test";
import {
	lastChanges,
	type NoteFact,
	noteRecords,
	recordOf,
	restoredByPerson,
	wrongRuns,
} from "./record";

const FLOW = { kind: "flow", flow: "nightly" } as const;
const given = (at: number, runId: string, stepId: string, notes: string[]) =>
	({ kind: "given", at, runId, stepId, notes }) satisfies NoteFact;
const judged = (
	at: number,
	runId: string,
	sessionId: string | null,
	helped: string[],
	wrong: string[],
) =>
	({ kind: "judged", at, runId, sessionId, helped, wrong }) satisfies NoteFact;
const changed = (
	at: number,
	note: string,
	change: Extract<NoteFact, { kind: "changed" }>["change"],
) =>
	({
		kind: "changed",
		at,
		runId: "r1",
		note,
		change,
		scope: FLOW,
		file: "f.md",
		reason: null,
	}) satisfies NoteFact;

describe("noteRecords", () => {
	test("counts the steps that got a note, the last report of each session, and each time it was seen again", () => {
		const facts: NoteFact[] = [
			given(1, "r1", "s1", ["a", "b"]),
			given(2, "r1", "s1", ["a"]),
			given(3, "r2", "s1", ["a"]),
			judged(4, "r1", "x", ["a"], []),
			judged(5, "r1", "x", [], ["a"]),
			judged(6, "r2", "y", ["a", "b"], ["b"]),
			judged(7, "r3", null, [], ["b"]),
			judged(8, "r4", null, [], ["b"]),
			changed(9, "a", "seen-again"),
			changed(10, "a", "seen-again"),
		];
		const records = noteRecords(facts);
		expect(recordOf(records, "a")).toEqual({
			given: 2,
			helped: 1,
			wrong: 1,
			seenAgain: 2,
		});
		expect(recordOf(records, "b")).toEqual({
			given: 1,
			helped: 0,
			wrong: 3,
			seenAgain: 0,
		});
		expect(recordOf(records, "none")).toEqual({
			given: 0,
			helped: 0,
			wrong: 0,
			seenAgain: 0,
		});
		expect(recordOf(noteRecords(facts, 3), "a").given).toBe(1);
	});
});

describe("wrongRuns", () => {
	test("counts runs, not reports, from a moment on", () => {
		const facts: NoteFact[] = [
			judged(1, "r1", "x", [], ["a"]),
			judged(2, "r1", "y", [], ["a"]),
			judged(3, "r2", "z", [], ["a"]),
			judged(4, "r3", "w", ["a"], []),
		];
		expect(wrongRuns(facts, "a", 0)).toBe(2);
		expect(wrongRuns(facts, "a", 3)).toBe(1);
		expect(wrongRuns(facts, "b", 0)).toBe(0);
	});
});

describe("lastChanges", () => {
	test("gives the last change of each note, and a seen again is none", () => {
		const facts: NoteFact[] = [
			changed(1, "a", "trial-started"),
			changed(2, "a", "retired"),
			changed(3, "a", "seen-again"),
			changed(1, "b", "trial-started"),
			changed(4, "b", "kept"),
		];
		const last = lastChanges(facts);
		expect(last.get("a")).toMatchObject({ change: "retired", at: 2 });
		expect(last.get("b")).toMatchObject({ change: "kept", at: 4 });
		expect(restoredByPerson(last, "a")).toBe(true);
		expect(restoredByPerson(last, "b")).toBe(false);
		expect(restoredByPerson(last, "c")).toBe(false);
	});
});
