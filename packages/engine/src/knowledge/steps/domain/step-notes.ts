import { instant } from "@nightshift/time";
import type { KeptNoteItem } from "./kept-notes";

export const MAX_STEP_NOTES = 12;
export const MAX_STEP_NOTE_CHARS = 2_000;

export type StepNote = {
	id: string;
	text: string;
};

export type StepNotes = { notes: StepNote[]; leftOut: number };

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
