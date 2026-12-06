import type { KnowledgeFolderLocks } from "../domain/folder-locks";
import { reconcileQuietly } from "../domain/merge";
import type { WorkingCopy } from "./ports";

export type ReconcileUnlessHeldPorts = {
	copy: Pick<WorkingCopy, "folder">;
	locks: Pick<KnowledgeFolderLocks, "held">;
	reconcile(projectId: string): Promise<unknown>;
};

export type ReconcileUnlessHeld = { projectId: string };

export const reconcileUnlessHeld =
	(ports: ReconcileUnlessHeldPorts) =>
	({ projectId }: ReconcileUnlessHeld): Promise<unknown> =>
		ports.locks.held(ports.copy.folder(projectId))
			? Promise.resolve()
			: reconcileQuietly(ports.reconcile, projectId);
