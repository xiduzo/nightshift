import {
	type LearningScope,
	learningPreface,
	type NoteChange,
	PROPOSED_LEARNINGS_DIR,
	parseLearningNotes,
	proposedLearningAt,
	type WaitReason,
	withoutNote,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";

export type NearNote = {
	id: string;
	note: string;
	kept: boolean;
	similarity: number;
};

export type ComparedNote = { id: string; text: string; kept: boolean };

export type KeptNote = ComparedNote & { scope: LearningScope };

export type WaitingChange = NoteChange & { note: string | null };

type RunLevelLearning = null;

export type WaitingLearning = {
	id: string;
	runId: string;
	stepId: string | RunLevelLearning;
	notes: string[];
	scopes: LearningScope[];
	changes: (WaitingChange | null)[];
	waits?: (WaitReason | null)[];
	proposedAt: number;
	nearTo?: NearNote[][];
};

export type ProjectLearning = WaitingLearning & { projectId: string };

export type WaitingNote = { id: string; index: number; note?: string };

export type NotePerson = { id: string; name: string };

export type LearningStep = { runId: string; stepId?: string };

export const proposedPath = (id: string) => `${PROPOSED_LEARNINGS_DIR}/${id}`;

export const learningGone = () =>
	new Refusal(
		"not-found",
		"This learning no longer waits. Someone kept or deleted it.",
	);

export const learningUnavailable = () =>
	new Refusal(
		"unavailable",
		"Night Shift cannot get this learning now. Try again when the computer that keeps this Space is online.",
	);

export const noteGone = () =>
	new Refusal(
		"not-found",
		"This note no longer waits. Someone kept, changed or deleted it.",
	);

export const emptyNote = () => new Refusal("invalid", "Write the note first.");

export function waitingKey(
	entries: Iterable<readonly [string, { sha256: string }]>,
): string {
	const keys: string[] = [];
	for (const [path, entry] of entries) {
		if (proposedLearningAt(path)) keys.push(`${path}:${entry.sha256}`);
	}
	return keys.sort().join("\n");
}

export function byNewest(
	a: Pick<WaitingLearning, "proposedAt" | "id">,
	b: Pick<WaitingLearning, "proposedAt" | "id">,
): number {
	return b.proposedAt - a.proposedAt || a.id.localeCompare(b.id);
}

export function noteIn(
	text: string,
	at: WaitingNote,
): {
	note: string;
	scope: LearningScope;
	change: NoteChange | null;
	preface: string;
	rest: { text: string; notes: number };
} {
	const notes = parseLearningNotes(text);
	const index =
		at.note === undefined || notes[at.index]?.text === at.note
			? at.index
			: notes.findIndex((note) => note.text === at.note);
	const note = notes[index];
	const rest = withoutNote(text, index);
	if (note === undefined || rest === null) throw noteGone();
	return {
		note: note.text,
		scope: note.scope,
		change: note.change,
		preface: learningPreface(text),
		rest,
	};
}

export function withNearTo(
	learnings: readonly WaitingLearning[],
	close: readonly NearNote[][],
): WaitingLearning[] {
	let at = 0;
	return learnings.map((learning) => {
		const nearTo = learning.notes.map(() => close[at++] ?? []);
		return nearTo.some((near) => near.length > 0)
			? { ...learning, nearTo }
			: learning;
	});
}
