import type { KeptNotes } from "../../application/ports";
import {
	filesUnder,
	type KeptNoteFile,
	keptNoteItems,
	underNamespace,
} from "../../domain/kept-notes";

export type InMemoryKeptNotes = KeptNotes & {
	put(projectId: string, path: string, text: string, changedAt?: number): void;
	fail(error: unknown): void;
};

export function inMemoryKeptNotes(): InMemoryKeptNotes {
	const folders = new Map<string, Map<string, KeptNoteFile>>();
	let failure: { error: unknown } | null = null;
	return {
		put(projectId, path, text, changedAt = 1) {
			const files = folders.get(projectId) ?? new Map<string, KeptNoteFile>();
			folders.set(projectId, files);
			files.set(path, { path, text, changedAt });
		},
		fail(error) {
			failure = { error };
		},
		async search(namespacePrefix, { limit }) {
			if (failure) throw failure.error;
			const [projectId] = namespacePrefix;
			if (projectId === undefined) return [];
			const files = [...(folders.get(projectId)?.values() ?? [])];
			return keptNoteItems(projectId, filesUnder(files, namespacePrefix))
				.filter((item) => underNamespace(item.namespace, namespacePrefix))
				.slice(0, limit);
		},
	};
}
