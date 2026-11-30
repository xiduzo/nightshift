import type { ApiOutputs } from "../api";

export type WaitingLearning = ApiOutputs["knowledge"]["learnings"][number];

export function learningKey(learning: {
	projectId: string;
	id: string;
}): string {
	return `${learning.projectId}:${learning.id}`;
}

export function canKeep(learning: { notes: readonly string[] }): boolean {
	return learning.notes.length > 0;
}

export const ASK_A_MEMBER = "Ask a Member of this Space to review it.";

export type NoteScope = WaitingLearning["scopes"][number];

export type KeptNote = ApiOutputs["knowledge"]["keptLearnings"][number];

export type RetiredNote = ApiOutputs["knowledge"]["retiredLearnings"][number];

export type NoteAsk =
	| { kind: "new" }
	| { kind: "replaces" | "retires"; kept: string }
	| { kind: "gone"; was: "replaces" | "retires" };

export function noteAsk(change: WaitingLearning["changes"][number]): NoteAsk {
	if (!change) return { kind: "new" };
	return change.note === null
		? { kind: "gone", was: change.kind }
		: { kind: change.kind, kept: change.note };
}

export function learningAsks(
	learning: Pick<WaitingLearning, "notes" | "changes">,
): NoteAsk[] {
	return learning.notes.map((_, index) =>
		noteAsk(learning.changes[index] ?? null),
	);
}

export function askWords(
	ask: NoteAsk,
): { question: string; keep: string | null; other: string } | null {
	switch (ask.kind) {
		case "new":
			return null;
		case "replaces":
			return {
				question: "Replace the note you kept?",
				keep: "Replace note",
				other: "Keep old note",
			};
		case "retires":
			return {
				question: "Retire the note you kept?",
				keep: "Retire note",
				other: "Keep note",
			};
		case "gone":
			return {
				question: "The note you kept is no longer there.",
				keep: null,
				other: "Delete note",
			};
	}
}
