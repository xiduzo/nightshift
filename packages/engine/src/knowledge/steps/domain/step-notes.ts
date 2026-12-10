import { instant, iso } from "@nightshift/time";
import type { KeptNoteItem } from "./kept-notes";

export const MAX_STEP_NOTES = 12;
export const MAX_STEP_NOTE_CHARS = 2_000;

export const MAX_TRIAL_FIRST = 4;

export const PRIOR_HELPED = 0.5;
export const PRIOR_REPORTS = 3;

export type PickRecord = {
	given: number;
	helped: number;
	wrong: number;
	reported: number;
};

export function helpedShare(record: PickRecord | undefined): number {
	const { helped, wrong, reported } = record ?? {
		given: 0,
		helped: 0,
		wrong: 0,
		reported: 0,
	};
	return (
		(helped - wrong + PRIOR_HELPED) /
		(Math.max(reported, helped + wrong) + PRIOR_REPORTS)
	);
}

export type StepNote = {
	id: string;
	text: string;
	day: string;
	trial: boolean;
	ref: string;
};

const REF_LENGTH = 6;

export type StepNotes = { notes: StepNote[]; leftOut: number };

function bestFirst(
	items: readonly KeptNoteItem[],
	records: ReadonlyMap<string, PickRecord>,
): KeptNoteItem[] {
	return items
		.map((item, place) => ({ item, place }))
		.sort(
			(a, b) =>
				helpedShare(records.get(b.item.key)) -
					helpedShare(records.get(a.item.key)) ||
				instant(b.item.createdAt) - instant(a.item.createdAt) ||
				instant(b.item.updatedAt) - instant(a.item.updatedAt) ||
				b.place - a.place,
		)
		.map(({ item }) => item);
}

function leastGivenFirst(
	live: readonly KeptNoteItem[],
	records: ReadonlyMap<string, PickRecord>,
): KeptNoteItem[] {
	return live
		.filter(({ value }) => value.trial)
		.map((item, place) => ({ item, place }))
		.sort(
			(a, b) =>
				(records.get(a.item.key)?.given ?? 0) -
					(records.get(b.item.key)?.given ?? 0) || a.place - b.place,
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
		leastGivenFirst(live, records).slice(0, MAX_TRIAL_FIRST),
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
		notes.push({
			id: key,
			text: value.text,
			day: iso(instant(item.createdAt)).slice(0, 10),
			trial: value.trial,
			ref: key,
		});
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
