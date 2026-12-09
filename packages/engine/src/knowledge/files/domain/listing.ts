import {
	isHiddenFromReaders,
	type LearningMode,
	type PageReaderSetting,
} from "@nightshift/flows";
import type { KnowledgeFile } from "./paths";

export const KNOWLEDGE_FILES_WARNING = 2000;

export type KnowledgeListing = {
	files: KnowledgeFile[];
	proposed: number;
	shared: boolean;
	learningMode: LearningMode;
	reader: PageReaderSetting;
};

export type ListedEntry = {
	sha256: string;
	size: number;
	changedAt: number;
	deviceId: string;
	local?: true;
};

export function listedFiles(
	entries: ReadonlyMap<string, ListedEntry>,
): KnowledgeFile[] {
	const listed: KnowledgeFile[] = [];
	for (const [path, entry] of [...entries].sort(([a], [b]) =>
		a.localeCompare(b),
	)) {
		if (isHiddenFromReaders(path)) continue;
		listed.push({
			path,
			size: entry.size,
			changedAt: entry.changedAt,
			...(entry.local ? { local: true as const } : {}),
		});
	}
	return listed;
}

export type ListedDocument = {
	listed(): readonly KnowledgeFile[];
	entry(path: string): ListedEntry | undefined;
	learningMode(): LearningMode;
	reader(): PageReaderSetting;
};

export const ON_ANOTHER_DEVICE =
	"This file is larger than 10 MB. It stays on the computer that synced it.";

export const NOT_FETCHED =
	"Night Shift cannot get this file now. Try again when the computer that keeps this Space is online.";
