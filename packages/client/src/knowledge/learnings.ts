import type { ApiOutputs } from "../api";

/** One step's learnings that wait for a person, with its project. */
export type WaitingLearning = ApiOutputs["knowledge"]["learnings"][number];

/** A learning's key over every project: its id is only one in its project. */
export function learningKey(learning: {
	projectId: string;
	id: string;
}): string {
	return `${learning.projectId}:${learning.id}`;
}

/**
 * Keep waits for notes you can read: a person does not keep what they cannot
 * see. Delete does not.
 */
export function canKeep(learning: { notes: readonly string[] }): boolean {
	return learning.notes.length > 0;
}

/** What a person whose role does not let them decide can do. */
export const ASK_A_MEMBER = "Ask a Member of this Space to review it.";

/** Where a note applies: the project, one flow or one step of a flow. */
export type NoteScope = WaitingLearning["scopes"][number];

/** One note people kept, with how often steps got it and why to look at it again. */
export type KeptNote = ApiOutputs["knowledge"]["keptLearnings"][number];

/** One note a person retired, with who retired it and whether a newer note took its place. */
export type RetiredNote = ApiOutputs["knowledge"]["retiredLearnings"][number];

/**
 * What keeping a note that waits does, for the screen that asks:
 * `new` adds the note. `replaces` adds it and retires the kept note
 * `kept`. `retires` retires the kept note `kept` and adds nothing: the
 * note's own text is the reason. `gone`: the kept note it would change is
 * no longer there, so it cannot be kept.
 */
export type NoteAsk =
	| { kind: "new" }
	| { kind: "replaces" | "retires"; kept: string }
	| { kind: "gone"; was: "replaces" | "retires" };

/** What keeping a note does, from the change it proposes to a kept note. */
export function noteAsk(change: WaitingLearning["changes"][number]): NoteAsk {
	if (!change) return { kind: "new" };
	return change.note === null
		? { kind: "gone", was: change.kind }
		: { kind: change.kind, kept: change.note };
}

/** What keeping each note of a learning does, in the order of its notes. */
export function learningAsks(
	learning: Pick<WaitingLearning, "notes" | "changes">,
): NoteAsk[] {
	return learning.notes.map((_, index) =>
		noteAsk(learning.changes[index] ?? null),
	);
}

/**
 * The question a screen asks about a note that changes a kept note, and
 * its two answers. `keep` is null when the note cannot be kept. Null for
 * a new note: each screen has its own words for that.
 */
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
