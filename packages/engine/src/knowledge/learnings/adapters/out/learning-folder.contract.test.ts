import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fsLearningFolder } from "./fs-learning-folder";
import { inMemoryLearningFolder } from "./in-memory-learning-folder";
import { learningFolderContract } from "./learning-folder.contract";

learningFolderContract("in memory", async () => {
	const folder = inMemoryLearningFolder();
	return {
		folder,
		backupText: async (place, path) =>
			folder.backups.get(place)?.get(path) ?? null,
		close: async () => {},
	};
});

learningFolderContract("over fs", async () => {
	const dir = await mkdtemp(join(tmpdir(), "nightshift-learning-folder-"));
	return {
		folder: fsLearningFolder({ folder: (projectId) => join(dir, projectId) }),
		backupText: (place, path) =>
			readFile(join(place, "..", ...path.split("/")), "utf8").catch(() => null),
		close: () => rm(dir, { recursive: true, force: true }),
	};
});
