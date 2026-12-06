import type { KnowledgeFolderLocks } from "../domain/folder-locks";
import type { WorkingCopy } from "./ports";

export type RetryPendingFoldersPorts = {
	copy: Pick<WorkingCopy, "folder">;
	locks: Pick<KnowledgeFolderLocks, "held">;
	pending: ReadonlySet<string>;
	reconcile(projectId: string): Promise<unknown>;
};

export const retryPendingFolders =
	(ports: RetryPendingFoldersPorts) => async (): Promise<void> => {
		for (const projectId of [...ports.pending]) {
			if (ports.locks.held(ports.copy.folder(projectId))) continue;
			await ports.reconcile(projectId).catch(() => {});
		}
	};
