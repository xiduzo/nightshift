import type { Database } from "@nightshift/db";
import { now as timeNow } from "@nightshift/time";
import type { Access } from "../../access";
import type { TranscriptEntry } from "../../log";
import { type Kept, type ScopeFlows, wireKept } from "../kept";
import type { CloseNotes } from "../search";
import type {
	KnowledgeDocuments,
	KnowledgeReconciler,
	SpaceStatus,
} from "../sync";
import { followEndedRuns } from "./adapters/in/follow-ended-runs";
import { fsLearningFolder } from "./adapters/out/fs-learning-folder";
import { countWaitingNotes } from "./application/count-waiting-notes";
import { fileLearnedNotes } from "./application/file-learned-notes";
import { hearReconcile } from "./application/hear-reconcile";
import { keepReportedLearnings } from "./application/keep-reported-learnings";
import { listKnownLearnings } from "./application/list-known-learnings";
import { listProjectLearnings } from "./application/list-project-learnings";
import { listWaitingLearnings } from "./application/list-waiting-learnings";
import { lookBackAtRun } from "./application/look-back-at-run";
import type {
	AskLearner,
	CompareNotes,
	LearningsNotifications,
	RunsToLearnFrom,
} from "./application/ports";
import { proposeLearnings } from "./application/propose-learnings";
import { setLearningMode } from "./application/set-learning-mode";
import { settleLearning } from "./application/settle-learning";
import { settleNote } from "./application/settle-note";
import { tellLearning } from "./application/tell-learning";
import { createLookQueue, LOOK_TIMEOUT_MS } from "./domain/look-back";
import type { ListedReads } from "./domain/proposed";

export type LearningsDeps = {
	access: Pick<Access, "openSpace">;
	db: Database;
	folders: { folder(projectId: string): string };
	documents: Pick<KnowledgeDocuments, "open">;
	archive: ListedReads["archive"];
	status: Pick<SpaceStatus, "spaceOf">;
	holds: Pick<KnowledgeReconciler, "startStep">;
	notifications: LearningsNotifications;
	flows: ScopeFlows;
	closeNotes?: CloseNotes;
	now?: () => number;
};

export type FollowRunsDeps = {
	runs: RunsToLearnFrom;
	learn: AskLearner;
	lines: (entries: readonly TranscriptEntry[], max: number) => string[];
	compareNotes: CompareNotes;
	timeoutMs?: number;
};

export type RunLearnings = {
	lookBack: ReturnType<typeof lookBackAtRun>;
	follow(): () => void;
	idle(): Promise<void>;
};

export type Learnings = {
	propose: ReturnType<typeof proposeLearnings>;
	known: ReturnType<typeof listKnownLearnings>;
	keepReported: ReturnType<typeof keepReportedLearnings>;
	waiting: ReturnType<typeof listWaitingLearnings>;
	ofProjects: ReturnType<typeof listProjectLearnings>;
	count: ReturnType<typeof countWaitingNotes>;
	settle: ReturnType<typeof settleLearning>;
	settleNote: ReturnType<typeof settleNote>;
	tell: ReturnType<typeof tellLearning>;
	kept: Kept["listKeptLearnings"];
	noteMoments: Kept["listNoteMoments"];
	retired: Kept["listRetiredLearnings"];
	retire: Kept["retireNote"];
	restore: Kept["restoreNote"];
	move: Kept["moveNote"];
	reconciled: ReturnType<typeof hearReconcile>;
	setLearningMode: ReturnType<typeof setLearningMode>;
	followRuns(deps: FollowRunsDeps): RunLearnings;
};

export function wireLearnings(deps: LearningsDeps): Learnings {
	const folder = fsLearningFolder(deps.folders);
	const { documents, archive, status, holds, notifications, flows } = deps;
	const now = deps.now ?? timeNow;

	const propose = proposeLearnings({ folder });
	const learningMode = async ({ projectId }: { projectId: string }) =>
		(await documents.open(projectId)).learningMode();
	const file = fileLearnedNotes({
		folder,
		status,
		documents,
		archive,
		mode: learningMode,
		propose,
		now,
	});
	const known = listKnownLearnings({ status, documents, archive });
	const keepReported = keepReportedLearnings({ file });
	const waiting = listWaitingLearnings({
		status,
		documents,
		archive,
		notifications,
		...(deps.closeNotes ? { closeNotes: deps.closeNotes } : {}),
	});
	const ofProjects = listProjectLearnings({ waiting });
	const count = countWaitingNotes({ status, documents, archive });
	const { access } = deps;
	const kept = wireKept({
		access,
		db: deps.db,
		folder,
		documents,
		archive,
		status,
		holds,
		flows,
		now,
	});

	return {
		propose,
		known,
		keepReported,
		waiting,
		ofProjects,
		count,
		settle: settleLearning({ access, folder, flows, documents, holds, now }),
		settleNote: settleNote({ access, folder, flows, documents, holds, now }),
		tell: tellLearning({ access, folder, flows, documents, holds, now }),
		kept: kept.listKeptLearnings,
		noteMoments: kept.listNoteMoments,
		retired: kept.listRetiredLearnings,
		retire: kept.retireNote,
		restore: kept.restoreNote,
		move: kept.moveNote,
		reconciled: hearReconcile({ notifications, known: new Map() }),
		setLearningMode: setLearningMode({ access, documents }),
		followRuns(late) {
			const queue = createLookQueue();
			const lookBack = lookBackAtRun({
				runs: late.runs,
				learn: late.learn,
				lines: late.lines,
				timeoutMs: late.timeoutMs ?? LOOK_TIMEOUT_MS,
				queue,
				learningMode,
				known,
				noteUses: kept.noteUses,
				noteMoments: kept.listNoteMoments,
				compareNotes: late.compareNotes,
				holds,
				file,
			});
			return {
				lookBack,
				follow: () => followEndedRuns(late.runs, lookBack),
				idle: queue.idle,
			};
		},
	};
}
