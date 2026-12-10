import { describe, expect, test } from "bun:test";
import {
	factsLine,
	learnedLines,
	type TellOutcome,
	tellReply,
	waitLine,
} from "./overview-words";

describe("the facts under the overview's heading", () => {
	test("files, their sources, and how often a question found an answer", () => {
		expect(factsLine({ files: 128, sources: 4, asked: 12, answered: 9 })).toBe(
			"128 files from 4 sources · 9 of 12 questions found an answer",
		);
		expect(factsLine({ files: 1, sources: 1, asked: 0, answered: 0 })).toBe(
			"1 file from 1 source",
		);
		expect(factsLine({ files: 3, sources: 0, asked: 1, answered: 0 })).toBe(
			"3 files · 0 of 1 question found an answer",
		);
	});

	test("with no file, how to start", () => {
		expect(factsLine({ files: 0, sources: 0, asked: 2, answered: 0 })).toBe(
			"No files yet. Tell a fact or paste a link to start.",
		);
	});
});

const nothing: TellOutcome = {
	note: false,
	read: [],
	agent: 0,
	started: true,
	gone: 0,
	unread: 0,
	failed: [],
};

describe("Night Shift's answer to a Tell", () => {
	test("a note", () => {
		expect(tellReply({ ...nothing, note: true })).toBe(
			"Saved. Agents read it from their next run.",
		);
	});

	test("links it reads: now, and how often it checks them", () => {
		expect(tellReply({ ...nothing, read: ["week"] })).toBe(
			"Night Shift reads the link now and checks it for changes every week.",
		);
		expect(tellReply({ ...nothing, read: ["day", "day"] })).toBe(
			"Night Shift reads the 2 links now and checks them for changes every day.",
		);
		expect(tellReply({ ...nothing, read: ["day", "once"] })).toBe(
			"Night Shift reads the 2 links now and checks them for changes every day.",
		);
		expect(tellReply({ ...nothing, read: ["day", "week"] })).toBe(
			"Night Shift reads the 2 links now and checks them for changes as you chose.",
		);
		expect(tellReply({ ...nothing, read: ["once"] })).toBe(
			"Night Shift reads the link now.",
		);
	});

	test("what an agent fetches, and what stays out", () => {
		expect(
			tellReply({ ...nothing, note: true, agent: 1, gone: 1, unread: 2 }),
		).toBe(
			"Saved. Agents read it from their next run. An agent fetches it now. What it saves shows in Files, under Look inside. One link does not load. Check the address and tell it again. Night Shift cannot read 2 links, so they stay out.",
		);
	});

	test("what did not save, and nothing at all", () => {
		expect(tellReply({ ...nothing, failed: ["This did not save: no."] })).toBe(
			"This did not save: no.",
		);
		expect(tellReply(nothing)).toBe("Nothing to save.");
	});
});

describe("what Night Shift learned", () => {
	test("is one sentence for each count that is not zero", () => {
		expect(
			learnedLines({
				learned: 4,
				proved: 2,
				restored: 3,
				retired: [
					{ reason: "not-helped" },
					{ reason: "same-note" },
					{ reason: "same-note" },
				],
			}),
		).toEqual([
			{
				kind: "learned",
				text: "Night Shift learned 4 notes. It tries them in the next runs.",
			},
			{
				kind: "proved",
				text: "2 notes proved themselves in their trial. Agents keep them.",
			},
			{
				kind: "restored",
				text: "Night Shift restored 3 notes. A rule retired them too early.",
			},
			{
				kind: "retired",
				text: "Night Shift retired 1 note. Agents no longer get it.",
			},
			{
				kind: "same",
				text: "Night Shift retired 2 notes that say the same as another note.",
			},
		]);
		expect(
			learnedLines({
				learned: 0,
				proved: 0,
				restored: 0,
				retired: [{ reason: "same-note" }],
			}),
		).toEqual([
			{
				kind: "same",
				text: "Night Shift retired 1 note that says the same as another note.",
			},
		]);
		expect(
			learnedLines({ learned: 1, proved: 1, restored: 1, retired: [] }),
		).toEqual([
			{
				kind: "learned",
				text: "Night Shift learned 1 note. It tries it in the next runs.",
			},
			{
				kind: "proved",
				text: "1 note proved itself in its trial. Agents keep it.",
			},
			{
				kind: "restored",
				text: "Night Shift restored 1 note. A rule retired it too early.",
			},
		]);
		expect(
			learnedLines({ learned: 0, proved: 0, restored: 0, retired: [] }),
		).toEqual([]);
	});
});

describe("why a note waits for a person", () => {
	const fresh = { kind: "new" } as const;

	test("says the reason in plain words", () => {
		expect(waitLine({ waits: "outside-text", ask: fresh })).toBe(
			"The run read text from outside the project, such as a web page. So Night Shift asks you first.",
		);
		expect(waitLine({ waits: "project-scope", ask: fresh })).toBe(
			"This note is for the whole project. Every flow gets it, so Night Shift asks you first.",
		);
		expect(waitLine({ waits: "mode-changed", ask: fresh })).toBe(
			"This note was on trial when you changed how Night Shift learns.",
		);
		expect(
			waitLine({ waits: "told-note", ask: { kind: "replaces", kept: "Old." } }),
		).toBe("This changes a note that you told. Only you change such a note.");
		expect(
			waitLine({ waits: "told-note", ask: { kind: "retires", kept: "Old." } }),
		).toBe("You told this note. Only you retire it.");
	});

	test("says nothing when the note itself says it, or in the mode that asks for each note", () => {
		expect(
			waitLine({ waits: "retires", ask: { kind: "gone", was: "retires" } }),
		).toBeNull();
		expect(waitLine({ waits: null, ask: fresh })).toBeNull();
	});
});
