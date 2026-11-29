import { instant } from "@nightshift/time";
import type { KeptNoteItem } from "./kept-notes";

/**
 * The kept notes a step gets before it starts (ADR 46, ADR 47): a small
 * set, so a note a person kept reaches the agent without a search. The
 * notes of the step's node come first, then of the run's top flow, then
 * of the project, and the newest first in each.
 */

/** A step gets at most this many kept notes. */
export const MAX_STEP_NOTES = 12;
/** The notes a step gets hold at most this many characters, all together. */
export const MAX_STEP_NOTE_CHARS = 2_000;

/** One kept note a step gets. */
export type StepNote = {
	/** Stable for the same words: `noteId` of its text. */
	id: string;
	text: string;
};

/** The kept notes a step gets, in the order it gets them, and how many the limits left out. */
export type StepNotes = { notes: StepNote[]; leftOut: number };

/**
 * The notes of one scope, the newest first. How new a note is: the day a
 * person told or kept it (`createdAt`). A note whose file does not say has
 * its file's time of change. Two notes of the same age: the later file
 * first, then the later place among `items`.
 */
function newestFirst(items: readonly KeptNoteItem[]): KeptNoteItem[] {
	return items
		.map((item, place) => ({ item, place }))
		.sort(
			(a, b) =>
				instant(b.item.createdAt) - instant(a.item.createdAt) ||
				instant(b.item.updatedAt) - instant(a.item.updatedAt) ||
				b.place - a.place,
		)
		.map(({ item }) => item);
}

/**
 * The notes a step gets, from the kept notes of each scope it is in
 * (`scopes`: the narrowest first): each note once, the narrowest scope
 * first and the newest first in a scope, while they fit `MAX_STEP_NOTES`
 * and `MAX_STEP_NOTE_CHARS`. A note that does not fit is left out and
 * counted, and a later, shorter one may still fit.
 */
export function stepNotes(
	scopes: readonly (readonly KeptNoteItem[])[],
): StepNotes {
	const notes: StepNote[] = [];
	const seen = new Set<string>();
	let chars = 0;
	let leftOut = 0;
	for (const { key, value } of scopes.flatMap(newestFirst)) {
		if (seen.has(key)) continue;
		seen.add(key);
		if (
			notes.length >= MAX_STEP_NOTES ||
			chars + value.text.length > MAX_STEP_NOTE_CHARS
		) {
			leftOut++;
			continue;
		}
		notes.push({ id: key, text: value.text });
		chars += value.text.length;
	}
	return { notes, leftOut };
}
