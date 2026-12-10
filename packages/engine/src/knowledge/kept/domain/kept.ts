import {
	ACCEPTED_LEARNINGS_DIR,
	keptTrialNote,
	type LearningScope,
	learningPathIn,
	learningPreface,
	learningScopeAt,
	type NoteChange,
	type NoteOrigin,
	parseLearningNotes,
	parseLearnings,
	type RetireMark,
	restoredNote,
	retiredNote,
	takeNote,
	trialNote,
} from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import { noteId } from "../../../contract";
import type { NoteDoubt } from "./doubt";

export type KeptRef = { file: string; id: string };

export type KeptLearning = {
	id: string;
	text: string;
	scope: LearningScope;
	by: string | null;
	how: "told" | "kept" | null;
	origin: NoteOrigin;
	day: string | null;
	file: string;
	given: number;
	lastGivenAt: number | null;
	doubt: NoteDoubt | null;
};

export type RetiredLearning = Pick<
	KeptLearning,
	"id" | "text" | "scope" | "by" | "how" | "day" | "origin"
> & {
	file: string;
	retiredBy: string | null;
	retiredDay: string | null;
	replaced: boolean;
	reason: string | null;
};

export const keptNoteGone = () =>
	new Refusal(
		"not-found",
		"This note is no longer kept. Someone retired, moved or changed it.",
	);

export const retiredNoteGone = () =>
	new Refusal(
		"not-found",
		"This note is no longer retired. Someone restored it.",
	);

export const changedNoteGone = (change: NoteChange) =>
	new Refusal(
		"not-found",
		change.kind === "replaces"
			? "The kept note that this note replaces is gone. Delete this note, or tell it as a new note."
			: "The kept note that this note retires is gone. Delete this note.",
	);

export type NoteFiles = {
	paths(dir: string): Promise<string[]>;
	text(path: string): Promise<string | null>;
	append(path: string, text: string): Promise<void>;
	write(path: string, text: string): Promise<void>;
	remove(path: string): Promise<void>;
};

async function moveNote(
	files: Omit<NoteFiles, "paths">,
	from: KeptRef,
	to: string,
	lines: (taken: string[]) => string[],
): Promise<boolean> {
	const text = await files.text(from.file);
	if (text === null) return false;
	const indexIn = (of: string) =>
		parseLearnings(of).findIndex((note) => noteId(note) === from.id);
	const index = indexIn(text);
	const taken = index === -1 ? null : takeNote(text, index);
	if (!taken) return false;
	for (let copy = indexIn(taken.rest.text); copy !== -1; ) {
		const again = takeNote(taken.rest.text, copy);
		if (!again) break;
		taken.rest = again.rest;
		copy = indexIn(taken.rest.text);
	}
	if (to === from.file) {
		const rest = taken.rest.text;
		const gap = rest === "" || rest.endsWith("\n") ? "" : "\n";
		await files.write(to, `${rest}${gap}${lines(taken.lines).join("\n")}\n`);
		return true;
	}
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

export const trialNoteGone = () =>
	new Refusal(
		"not-found",
		"This note is no longer on trial. It was kept or retired.",
	);

export const toldNoteStays = () =>
	new Refusal("invalid", "A person told this note. Only a person retires it.");

export async function retireKept(
	files: Omit<NoteFiles, "paths">,
	note: KeptRef,
	mark: RetireMark,
): Promise<boolean> {
	const to =
		learningPathIn(note.file, "accepted", "retired") ??
		learningPathIn(note.file, "trial", "retired") ??
		(learningPathIn(note.file, "retired", "accepted") && note.file);
	if (to === null) return false;
	return moveNote(files, note, to, (lines) => retiredNote(lines, mark));
}

export async function filedNote(
	files: Pick<NoteFiles, "text">,
	note: KeptRef,
): Promise<ReturnType<typeof parseLearningNotes>[number] | null> {
	const text = await files.text(note.file);
	if (text === null) return null;
	return (
		parseLearningNotes(text).find((each) => noteId(each.text) === note.id) ??
		null
	);
}

async function keepTrial(
	files: Omit<NoteFiles, "paths">,
	note: KeptRef,
	mark: { by: string; at: number },
): Promise<boolean> {
	const to = learningPathIn(note.file, "trial", "accepted");
	if (to === null) return false;
	return moveNote(files, note, to, (lines) => keptTrialNote(lines, mark));
}

export async function keepTrialInPlace(
	files: NoteFiles,
	note: KeptRef,
	mark: { by: string; at: number },
): Promise<KeptRef[] | null> {
	const found = await filedNote(files, note);
	if (!found || !(await keepTrial(files, note, mark))) return null;
	const replaced =
		found.change?.kind === "replaces"
			? await keptWithId(files, found.change.id)
			: [];
	for (const old of replaced) {
		await retireKept(files, old, { ...mark, replaced: true });
	}
	return replaced;
}

function onTrialAgain(lines: readonly string[], since: number): string[] {
	const [text = ""] = parseLearnings(lines.join("\n"));
	return trialNote(text, { at: since }, { isNew: false }).trimEnd().split("\n");
}

export async function restoreRetired(
	files: Omit<NoteFiles, "paths">,
	note: KeptRef,
	trial?: { since: number },
): Promise<boolean> {
	const to = learningPathIn(note.file, "retired", trial ? "trial" : "accepted");
	if (to === null) return false;
	return moveNote(
		files,
		note,
		to,
		trial ? (lines) => onTrialAgain(lines, trial.since) : restoredNote,
	);
}

export function movedPath(file: string, dir: string): string | null {
	if (learningPathIn(file, "accepted", "retired") === null) return null;
	return `${dir}/${file.slice(file.lastIndexOf("/") + 1)}`;
}

export function moveKept(
	files: Omit<NoteFiles, "paths">,
	note: KeptRef,
	to: string,
): Promise<boolean> {
	return moveNote(files, note, to, (lines) => lines);
}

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

export async function changeTargets(
	files: Pick<NoteFiles, "paths" | "text">,
	change: NoteChange | null,
): Promise<KeptRef[]> {
	if (!change) return [];
	const targets = await keptWithId(files, change.id);
	if (targets.length === 0) throw changedNoteGone(change);
	return targets;
}
