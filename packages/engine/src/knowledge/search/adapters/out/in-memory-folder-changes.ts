import type { MemoryFolders } from "../../../files/adapters/out/in-memory-knowledge-folders";
import type { FolderChanges } from "../../application/ports";

export function inMemoryFolderChanges(folders: MemoryFolders) {
	const marks = new Map<string, { folder: unknown; files: string }>();
	const look = (projectId: string) => {
		const folder = folders.get(projectId);
		if (!folder) return null;
		return {
			folder,
			files: JSON.stringify([...folder].sort(([a], [b]) => a.localeCompare(b))),
		};
	};
	const twin = {
		watchable: true,
		watching: (projectId: string) => marks.has(projectId),
		lose(projectId: string) {
			marks.delete(projectId);
		},
		watch(projectId: string) {
			const now = look(projectId);
			if (!twin.watchable || now === null || marks.has(projectId)) return;
			marks.set(projectId, now);
		},
		mark(projectId: string) {
			const now = look(projectId);
			if (!marks.has(projectId) || now === null) return false;
			marks.set(projectId, now);
			return true;
		},
		async unchanged(projectId: string) {
			const mark = marks.get(projectId);
			const now = look(projectId);
			return (
				mark !== undefined &&
				now !== null &&
				mark.folder === now.folder &&
				mark.files === now.files
			);
		},
		stop(projectId: string) {
			marks.delete(projectId);
		},
	};
	return twin satisfies FolderChanges;
}

export type InMemoryFolderChanges = ReturnType<typeof inMemoryFolderChanges>;
