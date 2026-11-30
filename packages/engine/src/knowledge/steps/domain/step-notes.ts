import { instant } from "@nightshift/time";
import type { KeptNoteItem } from "./kept-notes";

export const MAX_STEP_NOTES = 12;
export const MAX_STEP_NOTE_CHARS = 2_000;

export const MAX_TRIAL_FIRST = 4;

export type PickRecord = { helped: number; wrong: number; given: number };

export type StepNote = {
	id: string;
	text: string;
	trial: boolean;
	ref: string;
};

const REF_LENGTH = 6;

export type StepNotes = { notes: StepNote[]; leftOut: number };

function bestFirst(
	items: readonly KeptNoteItem[],
	records: ReadonlyMap<string, PickRecord>,
): KeptNoteItem[] {
	const score = (key: string) => {
		const record = records.get(key);
		return record ? record.helped - record.wrong : 0;
	};
	return items
		.map((item, place) => ({ item, place }))
		.sort(
			(a, b) =>
				score(b.item.key) - score(a.item.key) ||
				(records.get(b.item.key)?.given ?? 0) -
					(records.get(a.item.key)?.given ?? 0) ||
				instant(b.item.createdAt) - instant(a.item.createdAt) ||
				instant(b.item.updatedAt) - instant(a.item.updatedAt) ||
				b.place - a.place,
		)
		.map(({ item }) => item);
}

export function stepNotes(
	scopes: readonly (readonly KeptNoteItem[])[],
	records: ReadonlyMap<string, PickRecord> = new Map(),
): StepNotes {
	const notes: StepNote[] = [];
	const seen = new Set<string>();
	let chars = 0;
	let leftOut = 0;
	const all = scopes.flatMap((scope) => bestFirst(scope, records));
	const replaced = new Set(
		all.flatMap(({ value }) =>
			value.replaces === null ? [] : [value.replaces],
		),
	);
	const live = all.filter(({ key, value }) => {
		if (seen.has(key) || (!value.trial && replaced.has(key))) return false;
		seen.add(key);
		return true;
	});
	const first = new Set(
		live.filter(({ value }) => value.trial).slice(0, MAX_TRIAL_FIRST),
	);
	for (const item of [...first, ...live.filter((each) => !first.has(each))]) {
		const { key, value } = item;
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
