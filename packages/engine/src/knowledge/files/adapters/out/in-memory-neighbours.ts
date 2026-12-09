import type { LearningMode, PageReaderSetting } from "@nightshift/flows";
import type {
	ContentArchive,
	FolderSync,
	KnowledgeEntries,
	SpaceStatus,
	WaitingNotes,
} from "../../application/ports";
import { folderChecks } from "../../domain/folder-checks";
import { type ListedEntry, listedFiles } from "../../domain/listing";
import { inMemoryContentTexts } from "./in-memory-content-texts";
import { inMemoryFolderIndex } from "./in-memory-folder-index";
import { inMemoryKnowledgeFolders } from "./in-memory-knowledge-folders";
import { inMemoryViewCopies } from "./in-memory-view-copies";

export function inMemoryKnowledgeEntries() {
	const documents = new Map<string, Map<string, ListedEntry>>();
	const twin = {
		opened: 0,
		learningMode: "auto" as LearningMode,
		reader: { kind: "nightshift" } as PageReaderSetting,
		list(projectId: string, path: string, entry: ListedEntry) {
			const entries = documents.get(projectId) ?? new Map();
			entries.set(path, entry);
			documents.set(projectId, entries);
		},
		async open(projectId: string) {
			twin.opened++;
			return {
				listed: () => listedFiles(documents.get(projectId) ?? new Map()),
				entry: (path: string) => documents.get(projectId)?.get(path),
				learningMode: () => twin.learningMode,
				reader: () => twin.reader,
			};
		},
	};
	return twin satisfies KnowledgeEntries;
}

export function inMemorySpaceStatus() {
	const spaces = new Map<string, string>([["p1", "s1"]]);
	const twin = {
		shared: true,
		setSpace(projectId: string, spaceId: string | null) {
			if (spaceId === null) spaces.delete(projectId);
			else spaces.set(projectId, spaceId);
		},
		async spaceOf(projectId: string) {
			return spaces.get(projectId) ?? null;
		},
		async isShared() {
			return twin.shared;
		},
	};
	return twin satisfies SpaceStatus;
}

export function inMemoryContentArchive() {
	const contents = new Map<string, Uint8Array>();
	const twin = {
		failWith: null as unknown,
		keep(sha256: string, text: string) {
			contents.set(sha256, new TextEncoder().encode(text));
		},
		async read(ref: { kind: "content"; spaceId: string; sha256: string }) {
			if (twin.failWith !== null) throw twin.failWith;
			return contents.get(ref.sha256) ?? null;
		},
	};
	return twin satisfies ContentArchive;
}

export function inMemoryWaitingNotes() {
	const twin = {
		count: async () => twin.notes,
		notes: 0,
	};
	return twin satisfies WaitingNotes;
}

export function inMemoryFolderSync() {
	let hangs = false;
	const twin = {
		asked: [] as string[],
		hang() {
			hangs = true;
		},
		reconcileUnlessHeld(projectId: string): Promise<unknown> {
			twin.asked.push(projectId);
			return hangs ? new Promise(() => {}) : Promise.resolve();
		},
	};
	return twin satisfies FolderSync;
}

export function inMemoryFilesPorts() {
	const views = inMemoryViewCopies();
	const index = inMemoryFolderIndex();
	return {
		folders: inMemoryKnowledgeFolders(),
		index,
		views,
		texts: inMemoryContentTexts(),
		checks: folderChecks(),
		documents: inMemoryKnowledgeEntries(),
		status: inMemorySpaceStatus(),
		archive: inMemoryContentArchive(),
		notes: inMemoryWaitingNotes(),
		sync: inMemoryFolderSync(),
		deviceId: "laptop",
		markdown: {
			isMarkdown: (path: string) => path.endsWith(".md"),
			headings: (text: string) =>
				text.split("\n").flatMap((line) => {
					const match = /^(#{1,6})\s+(.+)$/.exec(line);
					return match?.[1] && match[2]
						? [{ level: match[1].length, text: match[2] }]
						: [];
				}),
		},
		intro: "Read this index first.",
	};
}
