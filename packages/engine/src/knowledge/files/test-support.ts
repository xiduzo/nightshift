import { KNOWLEDGE_INDEX_INTRO } from "@nightshift/agents/knowledge";
import type { FolderSnapshot } from "../../folder-snapshot";
import { isMarkdown, markdownHeadings } from "../search";
import { fsFolderIndex } from "./adapters/out/fs-folder-index";
import { fsViewCopies } from "./adapters/out/fs-view-copies";
import { openKnowledgeView } from "./application/open-knowledge-view";
import { writeKnowledgeIndex } from "./application/write-knowledge-index";
import type { KnowledgeFile } from "./domain/paths";

const writeIndex = writeKnowledgeIndex({
	index: fsFolderIndex(),
	markdown: { isMarkdown, headings: markdownHeadings },
	intro: KNOWLEDGE_INDEX_INTRO,
});

export const indexFolder = (snapshot: FolderSnapshot) =>
	writeIndex({ snapshot });

export const openView = (
	source: string,
	files: readonly KnowledgeFile[],
	folders: readonly string[],
) =>
	openKnowledgeView({ views: fsViewCopies(), writeIndex })({
		source,
		files,
		folders,
	});
