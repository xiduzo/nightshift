import type { FolderSnapshot } from "../../../folder-snapshot";
import { type Description, describeFile, isText } from "../domain/describe";
import {
	indexHolds,
	indexIsStale,
	indexText,
	isKeptNote,
} from "../domain/index-text";
import type { FolderIndex } from "./ports";

export type WriteKnowledgeIndexPorts = {
	index: FolderIndex;
	intro: string;
};

export type WriteKnowledgeIndex = {
	snapshot: Pick<FolderSnapshot, "dir" | "readable" | "newestReadable">;
};

export const writeKnowledgeIndex =
	(ports: WriteKnowledgeIndexPorts) =>
	async ({ snapshot }: WriteKnowledgeIndex): Promise<string> => {
		const { dir, readable: files, newestReadable: newest } = snapshot;
		const written = await ports.index.written(dir);
		if (written && !indexIsStale(written, files, newest, ports.intro)) {
			return indexHolds(written.text);
		}
		const documents = new Map<string, Description>();
		const described = await Promise.all(
			files
				.filter((file) => !isKeptNote(file.path))
				.map(async ({ path }) => {
					const source = await ports.index.source(dir, path);
					return "docs" in source || isText(path)
						? ([path, describeFile(path, source)] as const)
						: null;
				}),
		);
		for (const entry of described) {
			if (entry) documents.set(entry[0], entry[1]);
		}
		const text = indexText(files, documents, ports.intro);
		await ports.index.write(dir, text);
		return indexHolds(text);
	};
