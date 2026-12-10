import { describe, expect, test } from "bun:test";
import { parseInstant } from "@nightshift/time";
import { noteId } from "../../../contract";
import { type KeptNoteFile, keptNoteItems } from "./kept-notes";
import {
	MAX_STEP_NOTE_CHARS,
	MAX_STEP_NOTES,
	MAX_TRIAL_FIRST,
	namedNotes,
	stepNotes,
} from "./step-notes";

const DAY = 86_400_000;
const NOV_1 = parseInstant("2026-11-01T00:00:00Z");

const kept = (text: string, day: number) =>
	`- ${text}\n  Kept by Ada on 2026-11-${String(day).padStart(2, "0")}.\n`;

const file = (name: string, text: string, changedAt = NOV_1): KeptNoteFile => ({
	path: `learnings/accepted/${name}`,
	text,
	changedAt,
});

const picked = (...files: KeptNoteFile[]) =>
	stepNotes([keptNoteItems("p1", files)]);
const texts = (...files: KeptNoteFile[]) =>
	picked(...files).notes.map((note) => note.text);

describe("the kept notes a step gets", () => {
	test("no kept file, or a file with no note, gives none", () => {
		expect(stepNotes([])).toEqual({ notes: [], leftOut: 0 });
		expect(picked(file("a.md", "# Learnings of run r\n\nNo notes.\n"))).toEqual(
			{ notes: [], leftOut: 0 },
		);
	});

	test("the newest first: by the day of its line, then the later file, then the later line", () => {
		expect(
			texts(
				file(
					"a.md",
					`# Learnings people told\n\n${kept("Old.", 2)}${kept("New.", 9)}`,
					NOV_1 + 9 * DAY,
				),
				file("b.md", kept("Middle.", 5), NOV_1 + 20 * DAY),
				file("c.md", kept("Same day, later file.", 9), NOV_1 + 30 * DAY),
			),
		).toEqual(["Same day, later file.", "New.", "Middle.", "Old."]);
		expect(texts(file("a.md", "- First.\n- Second.\n", 1))).toEqual([
			"Second.",
			"First.",
		]);
	});

	test("a note with no day has the time its file changed", () => {
		expect(
			texts(
				file("a.md", "- Kept whole by a flow.\n", NOV_1 + 6 * DAY),
				file("b.md", `${kept("Before.", 5)}${kept("After.", 8)}`),
			),
		).toEqual(["After.", "Kept whole by a flow.", "Before."]);
	});

	test("at most 12 notes: the newest win, and the rest are counted", () => {
		const text = Array.from({ length: 15 }, (_, i) =>
			kept(`Note ${i + 1}.`, i + 1),
		).join("");
		const got = picked(file("a.md", text));
		expect(MAX_STEP_NOTES).toBe(12);
		expect(got.notes.map((note) => note.text)).toEqual(
			Array.from({ length: 12 }, (_, i) => `Note ${15 - i}.`),
		);
		expect(got.leftOut).toBe(3);
	});

	test("at most 2,000 characters: a note that does not fit is left out, a shorter older one still fits", () => {
		const long = (letter: string) => letter.repeat(900);
		const text = [
			kept("Short and old.", 1),
			kept(long("c"), 2),
			kept(long("b"), 3),
			kept(long("a"), 4),
		].join("");
		const got = picked(file("a.md", text));
		expect(MAX_STEP_NOTE_CHARS).toBe(2_000);
		expect(got.notes.map((note) => note.text)).toEqual([
			long("a"),
			long("b"),
			"Short and old.",
		]);
		expect(got.leftOut).toBe(1);
		expect(picked(file("a.md", `- ${"x".repeat(2_001)}\n`))).toEqual({
			notes: [],
			leftOut: 1,
		});
	});

	test("the same words are one note, with one id", () => {
		expect(
			picked(
				file("a.md", kept("Run  make first.", 3)),
				file("b.md", "- run make FIRST.\n- Ask before a deploy.\n", 1),
			),
		).toEqual({
			notes: [
				{
					id: noteId("run make first."),
					text: "Run  make first.",
					day: "2026-11-03",
					trial: false,
					ref: noteId("run make first.").slice(0, 6),
				},
				{
					id: noteId("Ask before a deploy."),
					text: "Ask before a deploy.",
					day: "1970-01-01",
					trial: false,
					ref: noteId("Ask before a deploy.").slice(0, 6),
				},
			],
			leftOut: 0,
		});
		expect(noteId("Run make first.")).toMatch(/^[0-9a-f]{16}$/);
		expect(noteId("Run make first.")).not.toBe(noteId("Run make second."));
	});

	test("the node's notes come first, then the flow's, then the project's, however new", () => {
		const items = keptNoteItems("p1", [
			file("a.md", `${kept("Project, newest.", 28)}${kept("Project.", 20)}`),
			file("flows/nightly/a.md", kept("Flow.", 10)),
			file("flows/nightly/nodes/review/fix/a.md", kept("Node.", 1)),
		]);
		const of = (kind: string) =>
			items.filter((item) => item.namespace.at(-1) === kind);
		const node = items.filter((item) => item.namespace.includes("node"));
		const flow = items.filter((item) => item.namespace.at(-1) === "nightly");
		expect(
			stepNotes([node, flow, of("project")]).notes.map((note) => note.text),
		).toEqual(["Node.", "Flow.", "Project, newest.", "Project."]);
	});

	test("under the limit the narrow scopes win: the project's oldest notes are left out", () => {
		const many = (scope: string, count: number) =>
			Array.from({ length: count }, (_, i) =>
				kept(`${scope} ${i + 1}.`, i + 1),
			).join("");
		const items = keptNoteItems("p1", [
			file("a.md", many("Project", 8)),
			file("flows/nightly/a.md", many("Flow", 5)),
			file("flows/nightly/nodes/fix/a.md", many("Node", 3)),
		]);
		const at = (last: string) =>
			items.filter((item) => item.namespace.at(-1) === last);
		const got = stepNotes([at("fix"), at("nightly"), at("project")]);
		expect(got.notes.map((note) => note.text)).toEqual([
			"Node 3.",
			"Node 2.",
			"Node 1.",
			"Flow 5.",
			"Flow 4.",
			"Flow 3.",
			"Flow 2.",
			"Flow 1.",
			"Project 8.",
			"Project 7.",
			"Project 6.",
			"Project 5.",
		]);
		expect(got.leftOut).toBe(4);
	});

	test("a note of two scopes is given once, in the narrowest", () => {
		const items = keptNoteItems("p1", [
			file("a.md", kept("Run make first.", 9)),
			file("flows/nightly/a.md", kept("Run make first.", 1)),
		]);
		const flow = items.filter((item) => item.namespace.length === 3);
		const project = items.filter((item) => item.namespace.length === 2);
		expect(stepNotes([flow, project])).toEqual({
			notes: [
				{
					id: noteId("Run make first."),
					text: "Run make first.",
					day: "2026-11-01",
					trial: false,
					ref: noteId("Run make first.").slice(0, 6),
				},
			],
			leftOut: 0,
		});
	});

	test("a note on trial is among the notes of its scope, and the kept note it replaces is not given", () => {
		const old = noteId("Use the old port.");
		const items = keptNoteItems("p1", [
			file(
				"flows/nightly/a.md",
				`${kept("Use the old port.", 3)}${kept("Stays.", 2)}`,
			),
			{
				path: "learnings/trial/flows/nightly/run-1.md",
				text: `- Use the new port.\n  On trial since 2026-11-20.\n  Replaces the kept note ${old}.\n`,
				changedAt: NOV_1 + 20 * DAY,
			},
		]);
		const got = stepNotes([items]);
		expect(got.notes.map(({ text, trial }) => [text, trial])).toEqual([
			["Use the new port.", true],
			["Stays.", false],
		]);
		expect(got.leftOut).toBe(0);
		const [fresh] = got.notes;
		expect(namedNotes(got.notes, [fresh?.ref ?? "", old.slice(0, 6)])).toEqual([
			noteId("Use the new port."),
		]);
	});

	test("in a scope, the note with the better share of helped reports comes first, then the newest", () => {
		const items = keptNoteItems("p1", [
			file(
				"a.md",
				`${kept("Newest.", 20)}${kept("Helped.", 2)}${kept("Wrong.", 19)}${kept("Never helped.", 3)}`,
			),
		]);
		const records = new Map([
			[noteId("Helped."), { given: 4, helped: 3, wrong: 1, reported: 4 }],
			[noteId("Wrong."), { given: 9, helped: 0, wrong: 1, reported: 9 }],
			[noteId("Never helped."), { given: 5, helped: 0, wrong: 0, reported: 5 }],
		]);
		expect(stepNotes([items], records).notes.map((note) => note.text)).toEqual([
			"Helped.",
			"Newest.",
			"Never helped.",
			"Wrong.",
		]);
		const flow = keptNoteItems("p1", [
			file("flows/nightly/a.md", kept("Of the flow.", 1)),
		]);
		expect(
			stepNotes([flow, items], records).notes.map((note) => note.text)[0],
		).toBe("Of the flow.");
	});

	test("a note that helped each time passes a note that more steps got and that helped less often", () => {
		const items = keptNoteItems("p1", [
			file("a.md", `${kept("Always there.", 2)}${kept("New and good.", 20)}`),
		]);
		const records = new Map([
			[
				noteId("Always there."),
				{ given: 100, helped: 20, wrong: 0, reported: 100 },
			],
			[noteId("New and good."), { given: 2, helped: 2, wrong: 0, reported: 2 }],
		]);
		expect(stepNotes([items], records).notes.map((note) => note.text)).toEqual([
			"New and good.",
			"Always there.",
		]);
	});

	test("a note with no report yet goes before a note that steps got and that did not help", () => {
		const items = keptNoteItems("p1", [
			file("a.md", `${kept("No report yet.", 2)}${kept("Did not help.", 20)}`),
		]);
		const records = new Map([
			[noteId("Did not help."), { given: 1, helped: 0, wrong: 0, reported: 1 }],
		]);
		expect(stepNotes([items], records).notes.map((note) => note.text)).toEqual([
			"No report yet.",
			"Did not help.",
		]);
	});

	test("notes on trial get the first places, at most 4, so a trial can be judged", () => {
		const trial = (n: number) => ({
			path: `learnings/trial/r${n}.md`,
			text: `- Trial ${n}.\n  On trial since 2026-11-0${n}.\n`,
			changedAt: NOV_1 + n * DAY,
		});
		const node = keptNoteItems("p1", [
			file(
				"flows/nightly/a.md",
				Array.from({ length: 12 }, (_, n) =>
					kept(`Kept ${n + 1}.`, n + 1),
				).join(""),
			),
		]);
		const project = keptNoteItems("p1", [1, 2, 3, 4, 5, 6].map(trial));
		const got = stepNotes([node, project]);
		expect(got.notes).toHaveLength(MAX_STEP_NOTES);
		expect(
			got.notes.slice(0, MAX_TRIAL_FIRST).map((note) => note.text),
		).toEqual(["Trial 6.", "Trial 5.", "Trial 4.", "Trial 3."]);
		expect(got.notes.slice(MAX_TRIAL_FIRST).every((note) => !note.trial)).toBe(
			true,
		);
		expect(got.leftOut).toBe(6);
	});

	test("the trial places go first to the notes on trial that steps got least often", () => {
		const trial = (n: number) => ({
			path: `learnings/trial/r${n}.md`,
			text: `- Trial ${n}.\n  On trial since 2026-11-0${n}.\n`,
			changedAt: NOV_1 + n * DAY,
		});
		const project = keptNoteItems("p1", [1, 2, 3, 4, 5, 6].map(trial));
		const got = (given: Record<number, number>) =>
			stepNotes(
				[project],
				new Map(
					Object.entries(given).map(([n, steps]) => [
						noteId(`Trial ${n}.`),
						{ given: steps, helped: 0, wrong: 0, reported: 0 },
					]),
				),
			)
				.notes.slice(0, MAX_TRIAL_FIRST)
				.map((note) => note.text);
		expect(got({ 6: 2, 5: 1, 4: 1, 3: 1 })).toEqual([
			"Trial 2.",
			"Trial 1.",
			"Trial 5.",
			"Trial 4.",
		]);
		expect(got({ 6: 1, 5: 1, 4: 1, 3: 1, 2: 1, 1: 1 })).toEqual([
			"Trial 6.",
			"Trial 5.",
			"Trial 4.",
			"Trial 3.",
		]);
	});
});
