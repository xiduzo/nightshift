import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { MemoryFolders } from "../../../files/adapters/out/in-memory-knowledge-folders";
import { folderChangesContract } from "./folder-changes.contract";
import { fsFolderChanges } from "./fs-folder-changes";
import { inMemoryFolderChanges } from "./in-memory-folder-changes";

folderChangesContract("in memory", async () => {
	const folders: MemoryFolders = new Map();
	let changedAt = 1;
	return {
		folderChanges: inMemoryFolderChanges(folders),
		async ensure(projectId) {
			if (!folders.has(projectId)) folders.set(projectId, new Map());
		},
		async put(projectId, path, text) {
			changedAt += 1;
			folders.get(projectId)?.set(path, { text, changedAt });
		},
		async remove(projectId) {
			folders.delete(projectId);
		},
		close: async () => {},
	};
});

folderChangesContract("over the file system", async () => {
	const root = await mkdtemp(join(tmpdir(), "nightshift-changes-"));
	const folder = (projectId: string) => join(root, projectId);
	const changes = fsFolderChanges(folder, 60_000);
	return {
		folderChanges: changes.reader(),
		async ensure(projectId) {
			await mkdir(folder(projectId), { recursive: true });
		},
		async put(projectId, path, text) {
			const file = join(folder(projectId), path);
			await mkdir(dirname(file), { recursive: true });
			await writeFile(file, text);
		},
		async remove(projectId) {
			await rm(folder(projectId), { recursive: true, force: true });
		},
		async close() {
			changes.close();
			await rm(root, { recursive: true, force: true });
		},
	};
});
