import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { NOT_TOPICS_FILE } from "@nightshift/flows";
import { writeWhole } from "../../../../archive";
import type { NotTopicsFile } from "../../application/ports";

export function fsNotTopicsFile(folders: {
	folder(projectId: string): string;
	ensure(projectId: string): Promise<string>;
}): NotTopicsFile {
	const fileOf = (projectId: string) =>
		join(folders.folder(projectId), ...NOT_TOPICS_FILE.split("/"));
	return {
		read: (projectId) => readFile(fileOf(projectId), "utf8").catch(() => null),
		async write(projectId, text) {
			await folders.ensure(projectId);
			await writeWhole(fileOf(projectId), text);
		},
	};
}
