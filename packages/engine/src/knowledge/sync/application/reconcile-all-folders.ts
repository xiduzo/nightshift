import type { KnowledgeFolderLocks } from "../domain/folder-locks";
import type { WorkingCopy } from "./ports";

export type ReconcileAllFoldersPorts = {
	copy: Pick<WorkingCopy, "folder" | "known">;
	locks: Pick<KnowledgeFolderLocks, "held">;
	reconcile(projectId: string): Promise<unknown>;
};

export const reconcileAllFolders =
	(ports: ReconcileAllFoldersPorts) => async (): Promise<void> => {
		for (const projectId of await ports.copy.known()) {
			if (ports.locks.held(ports.copy.folder(projectId))) continue;
			await ports.reconcile(projectId).catch((error) => {
				console.warn(
					`The knowledge of ${projectId} was not brought in step:`,
					error,
				);
			});
		}
	};
