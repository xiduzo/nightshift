import type { FolderSnapshot } from "../../../folder-snapshot";
import type { KnowledgeFolderLocks } from "../domain/folder-locks";
import { reconcileQuietly } from "../domain/merge";
import type { WorkingCopy } from "./ports";

export type HoldFolderPorts = {
	copy: Pick<WorkingCopy, "folder">;
	locks: KnowledgeFolderLocks;
	reconcile(projectId: string): Promise<FolderSnapshot | null>;
};

export type HoldFolder = { projectId: string };

export type KnowledgeStepHold = {
	snapshot: FolderSnapshot | null;
	done(): Promise<void>;
};

export const holdFolder =
	(ports: HoldFolderPorts) =>
	async ({ projectId }: HoldFolder): Promise<KnowledgeStepHold> => {
		const { locks } = ports;
		const root = ports.copy.folder(projectId);
		let snapshot: FolderSnapshot | null = null;
		if (locks.hold(root)) {
			snapshot = await reconcileQuietly(ports.reconcile, projectId);
		} else await locks.turnsEnded(root);
		let released = false;
		return {
			snapshot,
			async done() {
				if (released) return;
				released = true;
				if (locks.release(root)) {
					await reconcileQuietly(ports.reconcile, projectId);
				}
			},
		};
	};
