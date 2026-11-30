import {
	ACCEPTED_LEARNINGS_DIR,
	type LearningScope,
	type LearningState,
	learningPathIn,
	learningScopeAt,
	type NoteOrigin,
	noteOrigin,
	parseLearningNotes,
} from "@nightshift/flows";
import { noteId } from "../../../contract";

export type FolderNote = {
	id: string;
	file: string;
	scope: LearningScope;
	origin: NoteOrigin;
	note: ReturnType<typeof parseLearningNotes>[number];
};

export type NoteReads = {
	paths(dir: string): Promise<string[]>;
	text(path: string): Promise<string | null>;
};

function dirOf(state: LearningState): string {
	const kept = ACCEPTED_LEARNINGS_DIR;
	return state === "accepted"
		? kept
		: (learningPathIn(`${kept}/a.md`, "accepted", state) ?? "").slice(
				0,
				-"/a.md".length,
			);
}

function keptPath(path: string, state: LearningState): string | null {
	if (state === "accepted") {
		return learningPathIn(path, "accepted", "retired") === null ? null : path;
	}
	return learningPathIn(path, state, "accepted");
}

export function pathAfter(
	file: string,
	from: LearningState,
	to: LearningState,
): string {
	return learningPathIn(file, from, to) ?? file;
}

export async function folderNotes(
	files: NoteReads,
	state: LearningState,
): Promise<FolderNote[]> {
	const notes: FolderNote[] = [];
	for (const file of (await files.paths(dirOf(state))).sort()) {
		const kept = file.endsWith(".md") ? keptPath(file, state) : null;
		const scope = kept === null ? null : learningScopeAt(kept);
		if (scope === null) continue;
		const text = await files.text(file);
		if (text === null) continue;
		for (const note of parseLearningNotes(text)) {
			notes.push({
				id: noteId(note.text),
				file,
				scope,
				origin: noteOrigin(note, file),
				note,
			});
		}
	}
	return notes;
}
