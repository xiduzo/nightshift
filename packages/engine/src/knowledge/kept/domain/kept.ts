import {
	ACCEPTED_LEARNINGS_DIR,
	keptLearningPath,
	type LearningScope,
	learningPreface,
	learningScopeAt,
	type NoteChange,
	parseLearnings,
	restoredNote,
	retiredLearningPath,
	retiredNote,
	takeNote,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { noteId } from "../../../contract";
import type { NoteDoubt } from "./doubt";

/**
 * The notes a person kept, and what a person does with one after that
 * (ADR 48): retire it, restore it, or move it to another scope. A note
 * is never deleted here, and nothing here changes a note by itself.
 *
 * A retired note is in `learnings/retired/`, at the path its file had in
 * `learnings/accepted/`. Under it, a line says who retired it and when.
 * No person and no agent reads that folder, and no step gets its notes.
 */

/**
 * One note of a kept or a retired file: the file, by its path in the
 * knowledge folder, and the id of the note (`noteId` of its words).
 */
export type KeptRef = { file: string; id: string };

/** One kept note, as the apps list it. */
export type KeptLearning = {
	/** `noteId` of its words: what the events of the steps name. */
	id: string;
	text: string;
	/** The scope its file's folder gives it. */
	scope: LearningScope;
	/** Who kept or told it. Null: its file does not say. */
	by: string | null;
	/** `told`: that person wrote it. `kept`: that person kept what was proposed. Null: its file does not say. */
	how: "told" | "kept" | null;
	/** The day it was kept or told (`2026-11-16`). Null: its file does not say. */
	day: string | null;
	/** Its file, by its path in the knowledge folder: what retires or moves it, with `id`. */
	file: string;
	/** How many steps got it before they started, in the last 30 days. */
	given: number;
	/** Epoch ms: when a step last got it in those days. Null: none did. */
	lastGivenAt: number | null;
	/** Why a person should look at it again. Null: no reason. Never stored. */
	doubt: NoteDoubt | null;
};

/** One retired note, as the apps list it for a restore. */
export type RetiredLearning = Pick<
	KeptLearning,
	"id" | "text" | "scope" | "by" | "how" | "day"
> & {
	/** Its file in `learnings/retired/`: what restores it, with `id`. */
	file: string;
	/** Who retired it. Null: its file does not say. */
	retiredBy: string | null;
	/** The day it was retired. Null: its file does not say. */
	retiredDay: string | null;
	/** A newer note took its place. */
	replaced: boolean;
};

/** The note is no longer in its kept file. */
export const keptNoteGone = () =>
	new Refusal(
		"not-found",
		"This note is no longer kept. Someone retired, moved or changed it.",
	);

/** The note is no longer in its retired file. */
export const retiredNoteGone = () =>
	new Refusal(
		"not-found",
		"This note is no longer retired. Someone restored it.",
	);

/** A note that waits names a kept note that is gone. */
export const changedNoteGone = (change: NoteChange) =>
	new Refusal(
		"not-found",
		change.kind === "replaces"
			? "The kept note that this note replaces is gone. Delete this note, or tell it as a new note."
			: "The kept note that this note retires is gone. Delete this note.",
	);

/** The files of one project's learnings, as a use case reads and writes them. `paths`: the files in a folder, at any depth. */
export type NoteFiles = {
	paths(dir: string): Promise<string[]>;
	text(path: string): Promise<string | null>;
	append(path: string, text: string): Promise<void>;
	write(path: string, text: string): Promise<void>;
	remove(path: string): Promise<void>;
};

/**
 * Moves one note, with the lines under it, from its file to the file
 * `to`, as `lines` changes them. A new file starts with the lines before
 * the first note of the file it came from. The note is added first and
 * taken out after: a failure between the two leaves it twice, never lost.
 * A file with no note left goes. False: the file has no such note.
 */
async function moveNote(
	files: Omit<NoteFiles, "paths">,
	from: KeptRef,
	to: string,
	lines: (taken: string[]) => string[],
): Promise<boolean> {
	const text = await files.text(from.file);
	if (text === null) return false;
	const index = parseLearnings(text).findIndex(
		(note) => noteId(note) === from.id,
	);
	const taken = index === -1 ? null : takeNote(text, index);
	if (!taken) return false;
	const before = await files.text(to);
	const preface = learningPreface(text);
	const head =
		before === null
			? preface && `${preface}\n\n`
			: before === "" || before.endsWith("\n")
				? ""
				: "\n";
	await files.append(to, `${head}${lines(taken.lines).join("\n")}\n`);
	await (taken.rest.notes === 0
		? files.remove(from.file)
		: files.write(from.file, taken.rest.text));
	return true;
}

/** Who retires a note, when, and whether a newer note takes its place. */
export type RetireMark = { by: string; at: number; replaced: boolean };

/**
 * Retires one kept note: it leaves `learnings/accepted/` for the same
 * path under `learnings/retired/`, with who retired it. False: the path
 * is no kept file, or it has no such note.
 */
export async function retireKept(
	files: Omit<NoteFiles, "paths">,
	note: KeptRef,
	mark: RetireMark,
): Promise<boolean> {
	const to = retiredLearningPath(note.file);
	if (to === null) return false;
	return moveNote(files, note, to, (lines) => retiredNote(lines, mark));
}

/**
 * Restores one retired note: it goes back to the path it had in
 * `learnings/accepted/`, without the lines of its retire. False: the path
 * is no retired file, or it has no such note.
 */
export async function restoreRetired(
	files: Omit<NoteFiles, "paths">,
	note: KeptRef,
): Promise<boolean> {
	const to = keptLearningPath(note.file);
	if (to === null) return false;
	return moveNote(files, note, to, restoredNote);
}

/**
 * Where a kept file's notes go for another scope: the file of the same
 * name in that scope's folder. Null: the path is no kept file.
 */
export function movedPath(file: string, dir: string): string | null {
	if (retiredLearningPath(file) === null) return null;
	return `${dir}/${file.slice(file.lastIndexOf("/") + 1)}`;
}

/** Moves one kept note to the kept file `to`, with the lines under it. False: its file has no such note. */
export function moveKept(
	files: Omit<NoteFiles, "paths">,
	note: KeptRef,
	to: string,
): Promise<boolean> {
	return moveNote(files, note, to, (lines) => lines);
}

/** Every kept note of the folder with this id: the same words can be kept in two files. */
export async function keptWithId(
	files: Pick<NoteFiles, "paths" | "text">,
	id: string,
): Promise<KeptRef[]> {
	const found: KeptRef[] = [];
	for (const file of (await files.paths(ACCEPTED_LEARNINGS_DIR)).sort()) {
		if (learningScopeAt(file) === null || !file.endsWith(".md")) continue;
		const text = await files.text(file);
		if (text?.includes("- ") !== true) continue;
		if (parseLearnings(text).some((note) => noteId(note) === id)) {
			found.push({ file, id });
		}
	}
	return found;
}

/**
 * What keeping a note that changes a kept note needs first: the kept
 * notes it names. Refuses when they are gone, so nothing is kept and the
 * note still waits. No change: none.
 */
export async function changeTargets(
	files: Pick<NoteFiles, "paths" | "text">,
	change: NoteChange | null,
): Promise<KeptRef[]> {
	if (!change) return [];
	const targets = await keptWithId(files, change.id);
	if (targets.length === 0) throw changedNoteGone(change);
	return targets;
}
