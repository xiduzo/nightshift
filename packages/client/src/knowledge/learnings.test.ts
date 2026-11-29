import { describe, expect, test } from "bun:test";

import {
	askWords,
	canKeep,
	learningAsks,
	type WaitingLearning,
} from "./learnings";

function learning(projectId: string, id: string): WaitingLearning {
	return {
		id,
		projectId,
		runId: "r1",
		stepId: "s1",
		notes: ["The tests run with bun test."],
		scopes: [{ kind: "project" }],
		changes: [null],
		proposedAt: 0,
		mayDecide: true,
	};
}

describe("what you may do with a learning", () => {
	test("keep waits for notes you can read", () => {
		expect(canKeep(learning("p1", "a"))).toBe(true);
		expect(canKeep({ notes: [] })).toBe(false);
	});
});

describe("what keeping a note does", () => {
	test("adds a new note, replaces a kept note or retires one, and cannot change one that is gone", () => {
		expect(
			learningAsks({
				notes: ["New.", "Better.", "It is wrong.", "Better again.", "Wrong."],
				changes: [
					null,
					{ kind: "replaces", id: "a", note: "Old." },
					{ kind: "retires", id: "b", note: "Kept." },
					{ kind: "replaces", id: "c", note: null },
					{ kind: "retires", id: "d", note: null },
				],
			}),
		).toEqual([
			{ kind: "new" },
			{ kind: "replaces", kept: "Old." },
			{ kind: "retires", kept: "Kept." },
			{ kind: "gone", was: "replaces" },
			{ kind: "gone", was: "retires" },
		]);
	});
});

describe("the question about a note that changes a kept note", () => {
	test("names what Keep does on its button", () => {
		expect(askWords({ kind: "new" })).toBeNull();
		expect(askWords({ kind: "replaces", kept: "Old." })?.keep).toBe(
			"Replace note",
		);
		expect(askWords({ kind: "retires", kept: "Old." })?.keep).toBe(
			"Retire note",
		);
	});

	test("offers no Keep when the kept note is gone", () => {
		expect(askWords({ kind: "gone", was: "retires" })).toEqual({
			question: "The note you kept is no longer there.",
			keep: null,
			other: "Delete note",
		});
	});
});
