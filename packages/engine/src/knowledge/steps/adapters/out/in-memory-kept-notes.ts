import type { KeptNotes } from "../../application/ports";
import {
	filesUnder,
	type KeptNoteFile,
	keptNoteItems,
	underNamespace,
} from "../../domain/kept-notes";

/** The kept notes in memory: the files a test puts, by project and path. */
export type InMemoryKeptNotes = KeptNotes & {
	/** Puts a file in the project's knowledge folder, or writes it again. */
	put(projectId: string, path: string, text: string, changedAt?: number): void;
	/** From now on a search fails with this. */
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
