import { instant } from "@nightshift/time";
import type { KeptNoteItem } from "./kept-notes";

export const MAX_STEP_NOTES = 12;
export const MAX_STEP_NOTE_CHARS = 2_000;

export type StepNote = {
	id: string;
	text: string;
	trial: boolean;
	ref: string;
};

const REF_LENGTH = 6;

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
	const all = scopes.flatMap(newestFirst);
	const replaced = new Set(
		all.flatMap(({ value }) =>
			value.replaces === null ? [] : [value.replaces],
		),
	);
	for (const { key, value } of all) {
		if (seen.has(key) || (!value.trial && replaced.has(key))) continue;
		seen.add(key);
		if (
			notes.length >= MAX_STEP_NOTES ||
			chars + value.text.length > MAX_STEP_NOTE_CHARS
		) {
			leftOut++;
			continue;
		}
		notes.push({ id: key, text: value.text, trial: value.trial, ref: key });
		chars += value.text.length;
	}
	const refs = notes.map((note) => note.id.slice(0, REF_LENGTH));
	return {
		notes: notes.map((note, i) => ({
			...note,
			ref:
				refs.indexOf(refs[i] ?? "") === refs.lastIndexOf(refs[i] ?? "")
					? (refs[i] ?? note.id)
					: note.id,
		})),
		leftOut,
	};
}

export function namedNotes(
	notes: readonly StepNote[],
	refs: readonly string[] = [],
): string[] {
	return notes.filter((note) => refs.includes(note.ref)).map((note) => note.id);
}
