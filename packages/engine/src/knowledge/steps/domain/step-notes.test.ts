import { describe, expect, test } from "bun:test";
import { parseInstant } from "@nightshift/time";
import {
	keptNoteFiles,
	MAX_STEP_NOTE_CHARS,
	MAX_STEP_NOTES,
	noteId,
	stepNotes,
} from "./step-notes";

const DAY = 86_400_000;
const NOV_1 = parseInstant("2026-11-01T00:00:00Z");

/** A kept note as `formatPersonNote` writes it, on a day of November 2026. */
const kept = (text: string, day: number) =>
	`- ${text}\n  Kept by Ada on 2026-11-${String(day).padStart(2, "0")}.\n`;

const texts = (files: Parameters<typeof stepNotes>[0]) =>
	stepNotes(files).notes.map((note) => note.text);

describe("the kept notes a step gets", () => {
	test("no kept file, or a file with no note, gives none", () => {
		expect(stepNotes([])).toEqual({ notes: [], leftOut: 0 });
		expect(
			stepNotes([
				{ text: "# Learnings of run r\n\nNo notes.\n", changedAt: 1 },
			]),
		).toEqual({ notes: [], leftOut: 0 });
	});

	test("the newest first: by the day of its line, then the later file, then the later line", () => {
		const files = [
			{
				text: `# Learnings people told\n\n${kept("Old.", 2)}${kept("New.", 9)}`,
				changedAt: NOV_1 + 9 * DAY,
			},
			{ text: kept("Middle.", 5), changedAt: NOV_1 + 20 * DAY },
			{ text: kept("Same day, later file.", 9), changedAt: NOV_1 + 30 * DAY },
		];
		expect(texts(files)).toEqual([
			"Same day, later file.",
			"New.",
			"Middle.",
			"Old.",
		]);
		expect(texts([{ text: "- First.\n- Second.\n", changedAt: 1 }])).toEqual([
			"Second.",
			"First.",
		]);
	});

	test("a note with no day has the time its file changed", () => {
		const files = [
			{ text: "- Kept whole by a flow.\n", changedAt: NOV_1 + 6 * DAY },
			{ text: `${kept("Before.", 5)}${kept("After.", 8)}`, changedAt: NOV_1 },
		];
		expect(texts(files)).toEqual([
			"After.",
			"Kept whole by a flow.",
			"Before.",
		]);
	});

	test("at most 12 notes: the newest win, and the rest are counted", () => {
		const text = Array.from({ length: 15 }, (_, i) =>
			kept(`Note ${i + 1}.`, i + 1),
		).join("");
		const picked = stepNotes([{ text, changedAt: NOV_1 }]);
		expect(MAX_STEP_NOTES).toBe(12);
		expect(picked.notes.map((note) => note.text)).toEqual(
			Array.from({ length: 12 }, (_, i) => `Note ${15 - i}.`),
		);
		expect(picked.leftOut).toBe(3);
	});

	test("at most 2,000 characters: a note that does not fit is left out, a shorter older one still fits", () => {
		const long = (letter: string) => letter.repeat(900);
		const text = [
			kept("Short and old.", 1),
			kept(long("c"), 2),
			kept(long("b"), 3),
			kept(long("a"), 4),
		].join("");
		const picked = stepNotes([{ text, changedAt: NOV_1 }]);
		expect(MAX_STEP_NOTE_CHARS).toBe(2_000);
		expect(picked.notes.map((note) => note.text)).toEqual([
			long("a"),
			long("b"),
			"Short and old.",
		]);
		expect(picked.leftOut).toBe(1);
		expect(
			stepNotes([{ text: `- ${"x".repeat(2_001)}\n`, changedAt: 1 }]),
		).toEqual({ notes: [], leftOut: 1 });
	});

	test("the same words are one note, with one id", () => {
		const files = [
			{ text: kept("Run  make first.", 3), changedAt: NOV_1 },
			{ text: "- run make FIRST.\n- Ask before a deploy.\n", changedAt: 1 },
		];
		expect(stepNotes(files)).toEqual({
			notes: [
				{ id: noteId("run make first."), text: "Run  make first." },
				{ id: noteId("Ask before a deploy."), text: "Ask before a deploy." },
			],
			leftOut: 0,
		});
		expect(noteId("Run make first.")).toMatch(/^[0-9a-f]{16}$/);
		expect(noteId("Run make first.")).not.toBe(noteId("Run make second."));
	});
});

describe("the kept files a step's notes come from", () => {
	test("only the markdown files of learnings/accepted, the newest first", () => {
		const files = [
			{ path: "learnings/accepted/run-1.s1.md", changedAt: 1 },
			{ path: "learnings/accepted/told-ada.md", changedAt: 3 },
			{ path: "learnings/accepted/notes.txt", changedAt: 4 },
			{ path: "learnings/proposed/run-2.s1.md", changedAt: 5 },
			{ path: "learnings/accepted-old/a.md", changedAt: 6 },
			{ path: "wiki/Home.md", changedAt: 7 },
		];
		expect(keptNoteFiles(files).map((file) => file.path)).toEqual([
			"learnings/accepted/told-ada.md",
			"learnings/accepted/run-1.s1.md",
		]);
	});
});
