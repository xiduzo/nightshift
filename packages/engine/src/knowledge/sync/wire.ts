import type { Database } from "@nightshift/db";
import { now as timeNow } from "@nightshift/time";
import type { SyncedDocuments } from "../../documents";
import { LOCAL_ONLY_BYTES } from "../../file-loaders";
import type { KnowledgeFolders } from "../files";
import {
	type KnowledgeTimes,
	startKnowledgeTimers,
} from "./adapters/in/knowledge-timers";
import { drizzleProjectSpaces } from "./adapters/out/drizzle-project-spaces";
import {
	fsFolderChanges,
	type SharedFolderChanges,
} from "./adapters/out/fs-folder-changes";
import { fsWorkingCopy } from "./adapters/out/fs-working-copy";
import { yjsKnowledgeDocuments } from "./adapters/out/yjs-knowledge-documents";
import { collectUnlistedContent } from "./application/collect-unlisted-content";
import { holdFolder, type KnowledgeStepHold } from "./application/hold-folder";
import { measureKnowledgeDocuments } from "./application/measure-knowledge-documents";
import {
	type MoveProjectKnowledge,
	moveProjectKnowledge,
} from "./application/move-project-knowledge";
import type {
	ContentArchive,
	KnowledgeDocuments,
	MeasureNotes,
	ReconcileListener,
	SpaceHosts,
} from "./application/ports";
import { reconcileAllFolders } from "./application/reconcile-all-folders";
import { reconcileFolder } from "./application/reconcile-folder";
import { reconcileUnlessHeld } from "./application/reconcile-unless-held";
import { removeSourceFolder } from "./application/remove-source-folder";
import { retryPendingFolders } from "./application/retry-pending-folders";
import type { KnowledgeFolderLocks } from "./domain/folder-locks";
import { WATCH_FROM_FILES } from "./domain/merge";

export type SyncDeps = {
	db: Database;
	documents?: SyncedDocuments;
	folders: Pick<KnowledgeFolders, "folder" | "known" | "scan">;
	archive: ContentArchive;
	locks: KnowledgeFolderLocks;
	deviceId: string;
	hosts?: SpaceHosts;
	listener?: ReconcileListener;
	usage?: MeasureNotes;
	now?: () => number;
};

export type SpaceStatus = {
	spaceOf(projectId: string): Promise<string | null>;
	isShared(spaceId: string): Promise<boolean>;
};

export type KnowledgeReconciler = {
	reconcile(projectId: string): Promise<unknown>;
	startStep(projectId: string): Promise<KnowledgeStepHold>;
	reconcileUnlessHeld(projectId: string): Promise<unknown>;
	removeFolder(projectId: string, folder: string): Promise<number>;
	move(project: MoveProjectKnowledge): Promise<void>;
	reconcileAll(): Promise<void>;
	retryPending(): Promise<void>;
};

export type KnowledgeSync = {
	documents: KnowledgeDocuments;
	status: SpaceStatus;
	reconciler: KnowledgeReconciler;
	watches: SharedFolderChanges;
	startTimers(options: {
		keeps?: (spaceId: string) => Promise<boolean>;
		times?: Partial<KnowledgeTimes>;
	}): () => void;
};

export function wireSync(deps: SyncDeps): KnowledgeSync {
	const now = deps.now ?? timeNow;
	const copy = fsWorkingCopy(deps.folders);
	const documents = yjsKnowledgeDocuments({
		db: deps.db,
		...(deps.documents ? { documents: deps.documents } : {}),
	});
	const spaces = drizzleProjectSpaces(deps.db);
	const { archive, locks } = deps;
	const pending = new Set<string>();
	const watches = fsFolderChanges((projectId) =>
		deps.folders.folder(projectId),
	);

	const reconcileOne = reconcileFolder({
		copy,
		documents,
		archive,
		spaces,
		hosts: deps.hosts ?? {},
		listener: deps.listener ?? {},
		locks,
		pending,
		changes: watches.reader(),
		seen: new Map(),
		watchFrom: WATCH_FROM_FILES,
		deviceId: deps.deviceId,
		localOnlyBytes: LOCAL_ONLY_BYTES,
	});
	const reconcile = (projectId: string) => reconcileOne({ projectId });
	const startStep = holdFolder({ copy, locks, reconcile });
	const unlessHeld = reconcileUnlessHeld({ copy, locks, reconcile });
	const removeFolder = removeSourceFolder({
		copy,
		locks,
		documents,
		reconcile,
	});
	const move = moveProjectKnowledge({
		copy,
		documents,
		archive,
		locks,
		pending,
	});
	const reconcileAll = reconcileAllFolders({ copy, locks, reconcile });
	const retryPending = retryPendingFolders({ copy, locks, pending, reconcile });
	const measure = measureKnowledgeDocuments({
		documents,
		...(deps.usage ? { notes: deps.usage } : {}),
	});

	return {
		documents,
		status: {
			spaceOf: spaces.spaceOf,
			isShared: spaces.isShared,
		},
		reconciler: {
			reconcile,
			startStep: (projectId) => startStep({ projectId }),
			reconcileUnlessHeld: (projectId) => unlessHeld({ projectId }),
			removeFolder: (projectId, folder) => removeFolder({ projectId, folder }),
			move,
			reconcileAll,
			retryPending,
		},
		watches,
		startTimers({ keeps, times }) {
			const collect = keeps
				? collectUnlistedContent({
						archive,
						documents,
						spaces,
						hosts: { keeps },
						now,
					})
				: null;
			return startKnowledgeTimers(
				{ reconcileAll, retryPending, collect: () => collect?.(), measure },
				times,
			);
		},
	};
}
