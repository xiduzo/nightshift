import { createHash } from "node:crypto";
import { ACCEPTED_LEARNINGS_DIR, parseDatedLearnings } from "@nightshift/flows";

/**
 * The kept notes a step gets before it starts (ADR 46): a small set, the
 * newest first, so a note a person kept reaches the agent without a search.
 */

/** A step gets at most this many kept notes. */
export const MAX_STEP_NOTES = 12;
/** The notes a step gets hold at most this many characters, all together. */
export const MAX_STEP_NOTE_CHARS = 2_000;

/** A step gets the notes of at most this many kept files: the newest. */
const MAX_NOTE_FILES = 500;
/** What is read of one kept file, in bytes. */
export const NOTE_FILE_BYTES = 1024 * 1024;

/**
 * The kept files among `files` whose notes a step may get: the markdown
 * files of `learnings/accepted/`, the newest first, `MAX_NOTE_FILES` at
 * most.
 */
export function keptNoteFiles<File extends { path: string; changedAt: number }>(
	files: readonly File[],
): File[] {
	return files
		.filter(
			({ path }) =>
				path.startsWith(`${ACCEPTED_LEARNINGS_DIR}/`) && path.endsWith(".md"),
		)
		.sort((a, b) => b.changedAt - a.changedAt)
		.slice(0, MAX_NOTE_FILES);
}

/** One kept note a step gets. */
export type StepNote = {
	/** Stable for the same words: `noteId` of its text. */
	id: string;
	text: string;
};

/** The kept notes a step gets, newest first, and how many the limits left out. */
export type StepNotes = { notes: StepNote[]; leftOut: number };

/**
 * A note's id: the start of the SHA-256 of its words, in lower case with
 * single spaces. The same note in two files, or with other spacing, is one
 * note. An edit of its words makes another.
 */
export function noteId(text: string): string {
	const words = text.replace(/\s+/g, " ").trim().toLowerCase();
	return createHash("sha256").update(words).digest("hex").slice(0, 16);
}

/**
 * The notes of the kept files (`learnings/accepted/`) a step gets: each
 * note once, the newest first, while they fit `MAX_STEP_NOTES` and
 * `MAX_STEP_NOTE_CHARS`. A note that does not fit is left out and counted,
 * and an older, shorter one may still fit.
 *
 * How new a note is: the day a person told or kept it, from the line under
 * it. A note with no such line has its file's time of change. Two notes of
 * the same age: the later file first, then the later line of a file.
 */
export function stepNotes(
	files: readonly { text: string; changedAt: number }[],
): StepNotes {
	const all = files.flatMap((file) =>
		parseDatedLearnings(file.text).map((note, line) => ({
			id: noteId(note.text),
			text: note.text,
			at: note.at ?? file.changedAt,
			changedAt: file.changedAt,
			line,
		})),
	);
	all.sort(
		(a, b) => b.at - a.at || b.changedAt - a.changedAt || b.line - a.line,
	);
	const notes: StepNote[] = [];
	const seen = new Set<string>();
	let chars = 0;
	let leftOut = 0;
	for (const { id, text } of all) {
		if (seen.has(id)) continue;
		seen.add(id);
		if (
			notes.length >= MAX_STEP_NOTES ||
			chars + text.length > MAX_STEP_NOTE_CHARS
		) {
			leftOut++;
			continue;
		}
		notes.push({ id, text });
		chars += text.length;
	}
	return { notes, leftOut };
}
