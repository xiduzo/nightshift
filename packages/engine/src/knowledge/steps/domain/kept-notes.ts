import { createHash } from "node:crypto";
import {
	type LearningScope,
	learningScopeAt,
	parseLearningNotes,
} from "@nightshift/flows";
import { asDate, instant, iso } from "@nightshift/time";

/**
 * The notes people kept as a LangGraph long-term store names them (ADR
 * 47): a namespace per scope, a key per note, and the files as the only
 * place they are kept. Pure: the adapters give the files.
 *
 * | Scope   | Namespace                                              |
 * | ------- | ------------------------------------------------------ |
 * | project | `[projectId, "project"]`                               |
 * | flow    | `[projectId, "flow", <flow>]`                          |
 * | node    | `[projectId, "flow", <flow>, "node", ...<node ids>]`   |
 *
 * So `[projectId]` is before every note of a project, and
 * `[projectId, "flow", <flow>]` before the notes of a flow and of its nodes.
 */

/**
 * A note's id: the start of the SHA-256 of its words, in lower case with
 * single spaces. The same note in two files, or with other spacing, is one
 * note. An edit of its words makes another.
 */
export function noteId(text: string): string {
	const words = text.replace(/\s+/g, " ").trim().toLowerCase();
	return createHash("sha256").update(words).digest("hex").slice(0, 16);
}

/** What the store keeps of one note. */
export type KeptNoteValue = {
	text: string;
	/** The day a person told or kept it (`2026-11-16`). Null: its file does not say. */
	keptOn: string | null;
	/** Who told or kept it. Null: its file does not say. */
	by: string | null;
	/** Its file, by its path in the knowledge folder. */
	file: string;
};

/** One kept note, as an `Item` of the store. Its key is `noteId` of its text. */
export type KeptNoteItem = {
	namespace: string[];
	key: string;
	value: KeptNoteValue;
	/** The day it was kept, else the time its file changed. */
	createdAt: Date;
	/** The time its file changed. */
	updatedAt: Date;
};

/** A kept file as an adapter read it. */
export type KeptNoteFile = { path: string; text: string; changedAt: number };

/** A step reads the notes of at most this many kept files of a namespace: the newest. */
export const MAX_NOTE_FILES = 500;

/** The namespace of a scope's notes in a project. */
export function scopeNamespace(
	projectId: string,
	scope: LearningScope,
): string[] {
	switch (scope.kind) {
		case "project":
			return [projectId, "project"];
		case "flow":
			return [projectId, "flow", scope.flow];
		case "node":
			return [projectId, "flow", scope.flow, "node", ...scope.node.split("/")];
	}
}

/**
 * The namespace of a kept file's notes, by its path in the knowledge
 * folder. Null: the path is no markdown file of `learnings/accepted/`.
 */
export function namespaceOfFile(
	projectId: string,
	path: string,
): string[] | null {
	const scope = path.endsWith(".md") ? learningScopeAt(path) : null;
	return scope && scopeNamespace(projectId, scope);
}

/** Whether a namespace is `prefix`, or under it. */
export function underNamespace(
	namespace: readonly string[],
	prefix: readonly string[],
): boolean {
	return (
		prefix.length <= namespace.length &&
		prefix.every((part, i) => namespace[i] === part)
	);
}

/**
 * The kept files of a project whose namespace is `prefix` or under it,
 * among the files of `learnings/accepted/`: the newest
 * `MAX_NOTE_FILES`, in the order of their paths.
 */
export function filesUnder<File extends { path: string; changedAt: number }>(
	files: readonly File[],
	prefix: readonly string[],
): File[] {
	const [projectId] = prefix;
	if (projectId === undefined) return [];
	return files
		.filter((file) => {
			const namespace = namespaceOfFile(projectId, file.path);
			return namespace !== null && underNamespace(namespace, prefix);
		})
		.sort((a, b) => b.changedAt - a.changedAt)
		.slice(0, MAX_NOTE_FILES)
		.sort((a, b) => (a.path < b.path ? -1 : 1));
}

/**
 * The notes of a project's kept files as items, in the order of the files
 * and of their lines. The same words twice in one namespace are one item:
 * the newer one, and of two as new the later one.
 */
export function keptNoteItems(
	projectId: string,
	files: readonly KeptNoteFile[],
): KeptNoteItem[] {
	const items = new Map<string, KeptNoteItem>();
	for (const file of files) {
		const namespace = namespaceOfFile(projectId, file.path);
		if (namespace === null) continue;
		for (const note of parseLearningNotes(file.text)) {
			const key = noteId(note.text);
			const at = `${namespace.join("\n")}\n${key}`;
			const createdAt = asDate(note.at ?? file.changedAt);
			const before = items.get(at);
			if (before && instant(before.createdAt) > instant(createdAt)) continue;
			// The newer one takes the later place too.
			items.delete(at);
			items.set(at, {
				namespace,
				key,
				value: {
					text: note.text,
					keptOn: note.at === null ? null : iso(note.at).slice(0, 10),
					by: note.by,
					file: file.path,
				},
				createdAt,
				updatedAt: asDate(file.changedAt),
			});
		}
	}
	return [...items.values()];
}
