import { describe, expect, test } from "bun:test";
import type { NoteAsk } from "@nightshift/client";
import type { Flow, ProjectFlowMap } from "@nightshift/flows";

import { keepWords, learningKeep } from "./learning-words";

const fresh: NoteAsk = { kind: "new" };
const replaces: NoteAsk = { kind: "replaces", kept: "Old." };
const retires: NoteAsk = { kind: "retires", kept: "Old." };
const gone: NoteAsk = { kind: "gone", was: "retires" };

describe("the words of Keep and Delete for one step's notes", () => {
	test("stay Keep and Delete for new notes", () => {
		expect(keepWords([fresh, fresh])).toMatchObject({
			keep: "Keep",
			other: "Delete",
			summary: null,
			blocked: null,
		});
	});

	test("name the change on the button for one note that changes a kept note", () => {
		expect(keepWords([replaces])).toMatchObject({
			keep: "Replace note",
			other: "Keep old note",
			kept: "Replaced. Agents get the new note.",
		});
		expect(keepWords([retires])).toMatchObject({
			keep: "Retire note",
			other: "Keep note",
			kept: "Retired. Agents no longer get the note.",
		});
	});

	test("say in one sentence what Keep does for more notes", () => {
		expect(keepWords([fresh, replaces, retires, retires]).summary).toBe(
			"Keep adds 1 note, replaces 1 kept note and retires 2 kept notes. Delete changes no note you kept.",
		);
		expect(keepWords([retires, retires]).summary).toBe(
			"Keep retires 2 kept notes. Delete changes no note you kept.",
		);
	});

	test("block Keep when a kept note is gone", () => {
		expect(keepWords([fresh, gone]).blocked).toContain("no longer there");
	});
});

const flows: ProjectFlowMap = { nightly: { nodes: [] } as unknown as Flow };

describe("whether Keep of one step's notes can go", () => {
	const learning = {
		notes: ["A.", "It is wrong."],
		scopes: [
			{ kind: "flow", flow: "old" },
			{ kind: "flow", flow: "gone-too" },
		] as const,
		changes: [null, { kind: "retires", id: "a", note: "Kept." }] as const,
	};
	const input = {
		notes: learning.notes,
		scopes: [...learning.scopes],
		changes: [...learning.changes],
	};

	test("waits for a place when a flow of a note is gone, but not for a retire", () => {
		const keep = learningKeep(input, flows, null);
		expect(keep.placeGone).toBe("The flow old no longer exists.");
		expect(keep.mayKeep).toBe(false);
		expect(learningKeep(input, flows, { kind: "project" }).mayKeep).toBe(true);
	});

	test("goes at once while the flows load, and when each place is there", () => {
		expect(learningKeep(input, undefined, null).mayKeep).toBe(true);
		expect(
			learningKeep(
				{
					...input,
					scopes: [{ kind: "flow", flow: "nightly" }, { kind: "project" }],
				},
				flows,
				null,
			),
		).toMatchObject({ placeGone: null, mayKeep: true, hasPlace: true });
	});

	test("needs no place for retires only, and waits for notes it can read", () => {
		const retire = {
			notes: ["Why."],
			scopes: [{ kind: "flow", flow: "old" } as const],
			changes: [{ kind: "retires" as const, id: "a", note: "Kept." }],
		};
		expect(learningKeep(retire, flows, null)).toMatchObject({
			hasPlace: false,
			placeGone: null,
			mayKeep: true,
		});
		expect(
			learningKeep({ notes: [], scopes: [], changes: [] }, flows, null).mayKeep,
		).toBe(false);
	});
});
