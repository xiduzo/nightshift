import type { LearningScope } from "@nightshift/flows";

/**
 * Doubt about a kept note (ADR 48): a reason for a person to look at it
 * again. It is derived each time from the flows and the log, and never
 * stored. Nothing retires a note for it: a person decides.
 */

/** How far back the log is read for the notes the steps got. */
export const NOTE_USE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
export const NOTE_USE_MS = NOTE_USE_DAYS * DAY_MS;

/**
 * Why a person should look at a kept note again.
 *
 * - `stranded`: the project no longer has its flow or its node. A flow or
 *   a node got another name, or was removed. No step gets the note.
 * - `left-out`: steps in its scope got kept notes in the last 30 days,
 *   and none of them got this one. The limits left it out each time.
 * - `unused`: it was kept more than 30 days ago, and no step in its scope
 *   got kept notes in the last 30 days.
 */
export type NoteDoubt = "stranded" | "left-out" | "unused";

/**
 * One session of a step that got kept notes in its brief, or had some
 * left out (`KnowledgeNotesGiven`): when, which step, the ids of the
 * notes it got, and where the step is. No `flow`: a session outside a
 * flow's run, which is in the scope of the project only.
 */
export type NoteUse = {
	at: number;
	/** The step, by its run and its id. Null: the log does not say. */
	step: string | null;
	notes: readonly string[];
	flow?: string;
	node?: string;
};

/** Whether a session was in a scope: its step could get the notes of it. */
export function inScope(scope: LearningScope, use: NoteUse): boolean {
	switch (scope.kind) {
		case "project":
			return true;
		case "flow":
			return use.flow === scope.flow;
		case "node":
			return use.flow === scope.flow && use.node === scope.node;
	}
}

/** How many steps got a note among `uses`, and when the last one did. */
export function noteGets(
	id: string,
	uses: readonly NoteUse[],
): { given: number; lastGivenAt: number | null } {
	const steps = new Set<string>();
	let unnamed = 0;
	let lastGivenAt: number | null = null;
	for (const use of uses) {
		if (!use.notes.includes(id)) continue;
		if (use.step === null) unnamed++;
		else steps.add(use.step);
		lastGivenAt = Math.max(lastGivenAt ?? use.at, use.at);
	}
	return { given: steps.size + unnamed, lastGivenAt };
}

/**
 * The doubt about one kept note at `now`, or null. `keptAt`: when it was
 * kept, else when its file last changed. `exists`: the project has the
 * flow and the node of its scope. `uses`: the sessions of the project
 * that got kept notes in the last `NOTE_USE_DAYS` days. A session from
 * before the note was kept says nothing about it. A file names the day a
 * note was kept, not the hour, so a session counts from the next day on.
 */
export function noteDoubt(
	note: { id: string; scope: LearningScope; keptAt: number },
	facts: { exists: boolean; uses: readonly NoteUse[]; now: number },
): NoteDoubt | null {
	if (!facts.exists) return "stranded";
	const from = facts.now - NOTE_USE_MS;
	const since = facts.uses.filter(
		(use) =>
			use.at >= Math.max(from, note.keptAt + DAY_MS) &&
			use.at <= facts.now &&
			inScope(note.scope, use),
	);
	if (since.length === 0) return note.keptAt < from ? "unused" : null;
	return since.some((use) => use.notes.includes(note.id)) ? null : "left-out";
}
