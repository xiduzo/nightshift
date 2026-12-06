import { isKnowledgePath } from "../../files";
import type { KnowledgeFolderLocks } from "../domain/folder-locks";
import { folderPrefix, heldNow } from "../domain/removal";
import type { KnowledgeDocuments, WorkingCopy } from "./ports";

export type RemoveSourceFolderPorts = {
	copy: Pick<WorkingCopy, "folder">;
	locks: Pick<KnowledgeFolderLocks, "held">;
	documents: Pick<KnowledgeDocuments, "open">;
	reconcile(projectId: string): Promise<unknown>;
};

export type RemoveSourceFolder = { projectId: string; folder: string };

export const removeSourceFolder =
	(ports: RemoveSourceFolderPorts) =>
	async ({ projectId, folder }: RemoveSourceFolder): Promise<number> => {
		const prefix = folderPrefix(folder, isKnowledgePath);
		if (ports.locks.held(ports.copy.folder(projectId))) throw heldNow();
		await ports.reconcile(projectId);
		const document = await ports.documents.open(projectId);
		const paths = [...document.entries().keys()].filter((path) =>
			path.startsWith(prefix),
		);
		await document.apply({ delete: paths });
		await ports.reconcile(projectId);
		return paths.length;
	};
