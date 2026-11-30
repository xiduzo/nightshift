import { KNOWLEDGE_INDEX_INTRO } from "@nightshift/agents/knowledge";
import type { FolderSnapshot } from "../../folder-snapshot";
import { fileLoadersContentTexts } from "./adapters/out/file-loaders-content-texts";
import { fsFolderIndex } from "./adapters/out/fs-folder-index";
import { fsKnowledgeFolders } from "./adapters/out/fs-knowledge-folders";
import { fsViewCopies } from "./adapters/out/fs-view-copies";
import { timerWait } from "./adapters/out/timer-wait";
import { listDocumentFiles } from "./application/list-document-files";
import { listKnowledgeFiles } from "./application/list-knowledge-files";
import {
	type KnowledgeView,
	openKnowledgeView,
} from "./application/open-knowledge-view";
import type {
	ContentArchive,
	FolderSync,
	KnowledgeEntries,
	KnowledgeFolders,
	SpaceStatus,
	WaitingNotes,
} from "./application/ports";
import { readKnowledgeFile } from "./application/read-knowledge-file";
import { writeKnowledgeIndex } from "./application/write-knowledge-index";
import type { MarkdownRules } from "./domain/index-text";
import type { KnowledgeListing } from "./domain/listing";
import type { KnowledgeFile } from "./domain/paths";
import type { KnowledgeText, ReadFrom } from "./domain/text";

export type FilesDeps = {
	dataDir: string;
	deviceId: string;
	pageWaitMs?: number;
	documents: KnowledgeEntries;
	status: SpaceStatus;
	archive: ContentArchive;
	notes: WaitingNotes;
	sync: FolderSync;
	markdown: MarkdownRules;
};

export type KnowledgeReader = {
	files(projectId: string): Promise<KnowledgeFile[]>;
	listing(projectId: string): Promise<KnowledgeListing>;
	read(
		projectId: string,
		path: string,
		maxBytes: number,
		from?: ReadFrom,
	): Promise<KnowledgeText | null>;
};

export type KnowledgeFiles = {
	folders: KnowledgeFolders;
	reader: KnowledgeReader;
	writeIndex(
		snapshot: Pick<FolderSnapshot, "dir" | "readable" | "newestReadable">,
	): Promise<void>;
	openView(
		source: string,
		files: readonly KnowledgeFile[],
		folders: readonly string[],
	): Promise<KnowledgeView>;
};

export function wireFiles(deps: FilesDeps): KnowledgeFiles {
	const folders = fsKnowledgeFolders(deps.dataDir);
	const writeIndex = writeKnowledgeIndex({
		index: fsFolderIndex(),
		markdown: deps.markdown,
		intro: KNOWLEDGE_INDEX_INTRO,
	});
	const openView = openKnowledgeView({ views: fsViewCopies(), writeIndex });
	const listing = listKnowledgeFiles({
		sync: deps.sync,
		wait: timerWait(),
		pageWaitMs: deps.pageWaitMs ?? 2_000,
		status: deps.status,
		documents: deps.documents,
		notes: deps.notes,
	});
	const files = listDocumentFiles({ documents: deps.documents });
	const read = readKnowledgeFile({
		folders,
		status: deps.status,
		documents: deps.documents,
		archive: deps.archive,
		texts: fileLoadersContentTexts(),
		deviceId: deps.deviceId,
	});
	return {
		folders,
		reader: {
			files: (projectId) => files({ projectId }),
			listing: (projectId) => listing({ projectId }),
			read: (projectId, path, maxBytes, from) =>
				read({ projectId, path, maxBytes, ...(from ? { from } : {}) }),
		},
		writeIndex: (snapshot) => writeIndex({ snapshot }),
		openView: (source, files, only) =>
			openView({ source, files, folders: only }),
	};
}
