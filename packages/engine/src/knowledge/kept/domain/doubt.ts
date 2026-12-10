import type { LearningScope } from "@nightshift/flows";

export const NOTE_USE_DAYS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
export const NOTE_USE_MS = NOTE_USE_DAYS * DAY_MS;
export const NOTE_DOUBT_MS = 2 * NOTE_USE_MS;

export type NoteDoubt = "stranded" | "left-out" | "unused";

export const DOUBT_WORDS: Record<NoteDoubt, string> = {
	stranded: "Its flow or its step is gone.",
	unused: "No step ran where it applies for 30 days.",
	"left-out": "No step got it for 30 days.",
};

export const SAME_NOTE_WORDS = "Another note says the same.";

export function retiredWithoutCause(reason: string | null): boolean {
	return (
		reason !== null &&
		[...Object.values(DOUBT_WORDS), SAME_NOTE_WORDS].includes(reason)
	);
}

export type NoteUse = {
	at: number;
	step: string | null;
	notes: readonly string[];
	flow?: string;
	node?: string;
};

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

export function noteDoubt(
	note: { id: string; scope: LearningScope; keptAt: number },
	facts: { exists: boolean; uses: readonly NoteUse[]; now: number },
): NoteDoubt | null {
	if (!facts.exists) return "stranded";
	const from = facts.now - NOTE_USE_MS;
	const could = facts.uses.filter(
		(use) =>
			use.at >= note.keptAt + DAY_MS &&
			use.at <= facts.now &&
			inScope(note.scope, use),
	);
	const since = could.filter((use) => use.at >= from);
	if (since.length === 0) return note.keptAt < from ? "unused" : null;
	if (since.some((use) => use.notes.includes(note.id))) return null;
	return could.some((use) => use.at < from) ? "left-out" : null;
}
