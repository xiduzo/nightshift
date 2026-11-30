import {
	ACCEPTED_LEARNINGS_DIR,
	type LearningScope,
	learningPathIn,
	learningScopeAt,
	parseLearningNotes,
} from "@nightshift/flows";
import { asDate, instant, iso } from "@nightshift/time";
import { noteId } from "../../../contract";

export type KeptNoteValue = {
	text: string;
	keptOn: string | null;
	by: string | null;
	file: string;
	trial: boolean;
	replaces: string | null;
};

export const STEP_NOTE_DIRS: readonly string[] = [
	ACCEPTED_LEARNINGS_DIR,
	(
		learningPathIn(`${ACCEPTED_LEARNINGS_DIR}/a.md`, "accepted", "trial") ?? ""
	).slice(0, -"/a.md".length),
];

export function keptPathOf(path: string): string {
	return learningPathIn(path, "trial", "accepted") ?? path;
}

export type KeptNoteItem = {
	namespace: string[];
	key: string;
	value: KeptNoteValue;
	createdAt: Date;
	updatedAt: Date;
};

export type KeptNoteFile = { path: string; text: string; changedAt: number };

export const MAX_NOTE_FILES = 500;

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

export function namespaceOfFile(
	projectId: string,
	path: string,
): string[] | null {
	const scope = path.endsWith(".md") ? learningScopeAt(keptPathOf(path)) : null;
	return scope && scopeNamespace(projectId, scope);
}

export function underNamespace(
	namespace: readonly string[],
	prefix: readonly string[],
): boolean {
	return (
		prefix.length <= namespace.length &&
		prefix.every((part, i) => namespace[i] === part)
	);
}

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

export function keptNoteItems(
	projectId: string,
	files: readonly KeptNoteFile[],
): KeptNoteItem[] {
	const items = new Map<string, KeptNoteItem>();
	for (const file of files) {
		const namespace = namespaceOfFile(projectId, file.path);
		if (namespace === null) continue;
		const trial = keptPathOf(file.path) !== file.path;
		for (const note of parseLearningNotes(file.text)) {
			const key = noteId(note.text);
			const at = `${namespace.join("\n")}\n${key}`;
			const createdAt = asDate(note.at ?? note.trialSince ?? file.changedAt);
			const before = items.get(at);
			if (before && instant(before.createdAt) > instant(createdAt)) continue;
			items.delete(at);
			items.set(at, {
				namespace,
				key,
				value: {
					text: note.text,
					keptOn: note.at === null ? null : iso(note.at).slice(0, 10),
					by: note.by,
					file: file.path,
					trial,
					replaces:
						trial && note.change?.kind === "replaces" ? note.change.id : null,
				},
				createdAt,
				updatedAt: asDate(file.changedAt),
			});
		}
	}
	return [...items.values()];
}
