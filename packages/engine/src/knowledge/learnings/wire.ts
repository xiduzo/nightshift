import type { Database } from "@nightshift/db";
import { now as timeNow } from "@nightshift/time";
import type { Access } from "../../access";
import type { TranscriptEntry } from "../../log";
import {
	type CompareTrials,
	type Judge,
	type SpaceKeeper,
	wireJudge,
} from "../judge";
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
import { hasOutsideSource } from "./domain/route";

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
	keeper: SpaceKeeper;
	now?: () => number;
};

export type FollowRunsDeps = {
	runs: RunsToLearnFrom;
	learn: AskLearner;
	lines: (entries: readonly TranscriptEntry[], max: number) => string[];
	compareNotes: CompareNotes & CompareTrials;
	timeoutMs?: number;
};

export type RunLearnings = {
	lookBack: ReturnType<typeof lookBackAtRun>;
	correct: ReturnType<Judge["judging"]>["correctNotes"];
	judge: ReturnType<Judge["judging"]>["judgeRunNotes"];
	tidy: ReturnType<Judge["judging"]>["tidyNotes"];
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
	kept: Judge["listKeptNotes"];
	trial: Judge["listTrialNotes"];
	learned: Judge["readLearned"];
	noteRecords: Judge["readNoteRecords"];
	noteMoments: Kept["listNoteMoments"];
	retired: Judge["listRetiredNotes"];
	retire: Kept["retireNote"];
	restore: Kept["restoreNote"];
	keepTrial: Kept["keepNote"];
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
		...(deps.closeNotes ? { closeTo: deps.closeNotes.closeTo } : {}),
		now,
	});
	const outsideKnowledge = async ({ projectId }: { projectId: string }) =>
		hasOutsideSource(await flows.flows(projectId));
	const known = listKnownLearnings({ status, documents, archive });
	const keepReported = keepReportedLearnings({ file, outsideKnowledge });
	const { access } = deps;
	const waiting = listWaitingLearnings({
		access,
		status,
		documents,
		archive,
		notifications,
		...(deps.closeNotes ? { closeNotes: deps.closeNotes } : {}),
	});
	const ofProjects = listProjectLearnings({ access, waiting });
	const count = countWaitingNotes({ status, documents, archive });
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
	const judge = wireJudge({
		db: deps.db,
		kept,
		folder,
		learned: { mode: learningMode, file, propose, count },
		keeper: deps.keeper,
		flows,
		holds,
		status,
		documents,
		archive,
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
		kept: judge.listKeptNotes,
		trial: judge.listTrialNotes,
		learned: judge.readLearned,
		noteRecords: judge.readNoteRecords,
		noteMoments: kept.listNoteMoments,
		retired: judge.listRetiredNotes,
		retire: kept.retireNote,
		restore: kept.restoreNote,
		keepTrial: kept.keepNote,
		move: kept.moveNote,
		reconciled: hearReconcile({ notifications, known: new Map() }),
		setLearningMode: setLearningMode({
			access,
			documents,
			folder,
			holds,
			propose,
		}),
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
				outsideKnowledge,
				note: late.runs.noteKnowledge,
			});
			const rules = judge.judging({
				runs: late.runs,
				compare: late.compareNotes,
			});
			const judgeRun: typeof rules.judgeRunNotes = (request) =>
				queue.add(() => rules.judgeRunNotes(request));
			const tidy: typeof rules.tidyNotes = (request) =>
				queue.add(() => rules.tidyNotes(request));
			const correct: typeof rules.correctNotes = (request) =>
				queue.add(() => rules.correctNotes(request));
			return {
				lookBack,
				correct,
				judge: judgeRun,
				tidy,
				follow: () =>
					followEndedRuns(late.runs, lookBack, [correct, judgeRun, tidy]),
				idle: queue.idle,
			};
		},
	};
}
