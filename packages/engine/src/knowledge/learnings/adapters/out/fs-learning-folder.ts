import {
	appendFile,
	cp,
	mkdir,
	readdir,
	readFile,
	rm,
	stat,
} from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { writeWhole } from "../../../../archive";
import type { LearningFolder } from "../../application/ports";

export function fsLearningFolder(folders: {
	folder(projectId: string): string;
}): LearningFolder {
	const fileOf = (projectId: string, path: string) =>
		join(folders.folder(projectId), ...path.split("/"));
	return {
		async has(projectId, path) {
			return (await stat(fileOf(projectId, path)).catch(() => null)) !== null;
		},
		bytes: (projectId, path) =>
			readFile(fileOf(projectId, path)).catch(() => null),
		text: (projectId, path) =>
			readFile(fileOf(projectId, path), "utf8").catch(() => null),
		async append(projectId, path, data) {
			const file = fileOf(projectId, path);
			await mkdir(dirname(file), { recursive: true });
			await appendFile(file, data);
		},
		write: (projectId, path, text) => writeWhole(fileOf(projectId, path), text),
		remove: (projectId, path) => rm(fileOf(projectId, path), { force: true }),
		async backup(projectId, dir, name) {
			const from = fileOf(projectId, dir);
			if ((await stat(from).catch(() => null)) === null) return null;
			const folder = folders.folder(projectId);
			const to = join(
				dirname(folder),
				".backups",
				basename(folder),
				name,
				...dir.split("/"),
			);
			await mkdir(dirname(to), { recursive: true });
			await cp(from, to, { recursive: true, errorOnExist: true, force: false });
			return to;
		},
		async paths(projectId, dir) {
			const root = fileOf(projectId, dir);
			const entries = await readdir(root, {
				recursive: true,
				withFileTypes: true,
			}).catch(() => []);
			return entries
				.filter((entry) => entry.isFile())
				.map((entry) =>
					[
						dir,
						...join(entry.parentPath, entry.name)
							.slice(root.length + 1)
							.split(/[\\/]/),
					].join("/"),
				)
				.sort();
		},
	};
}
