import type { Database } from "@nightshift/db";
import type { Kept, ScopeFlows } from "../kept";
import type { KnowledgeReconciler } from "../sync";
import { drizzleNoteLog } from "./adapters/out/drizzle-note-log";
import { correctNotes } from "./application/correct-notes";
import { judgeRunNotes } from "./application/judge-run-notes";
import { listKeptNotes } from "./application/list-kept-notes";
import { listRetiredNotes } from "./application/list-retired-notes";
import {
	type FiledReads,
	listTrialNotes,
} from "./application/list-trial-notes";
import type {
	CompareTrials,
	JudgedRuns,
	JudgeFolder,
	LearnedNotes,
	SpaceKeeper,
} from "./application/ports";
import { readLearned } from "./application/read-learned";
import { readNoteRecords } from "./application/read-note-records";
import { tidyNotes } from "./application/tidy-notes";

export type JudgeDeps = FiledReads & {
	db: Database;
	kept: Pick<
		Kept,
		| "listKeptLearnings"
		| "listRetiredLearnings"
		| "keepTrialNote"
		| "retireNoteByRule"
		| "noteUses"
	>;
	folder: JudgeFolder;
	learned: LearnedNotes;
	keeper: SpaceKeeper;
	flows: ScopeFlows;
	holds: Pick<KnowledgeReconciler, "startStep">;
	now: () => number;
};

export type JudgingDeps = { runs: JudgedRuns; compare: CompareTrials };

export type Judge = {
	listKeptNotes: ReturnType<typeof listKeptNotes>;
	listRetiredNotes: ReturnType<typeof listRetiredNotes>;
	listTrialNotes: ReturnType<typeof listTrialNotes>;
	readLearned: ReturnType<typeof readLearned>;
	readNoteRecords: ReturnType<typeof readNoteRecords>;
	judging(late: JudgingDeps): {
		judgeRunNotes: ReturnType<typeof judgeRunNotes>;
		correctNotes: ReturnType<typeof correctNotes>;
		tidyNotes: ReturnType<typeof tidyNotes>;
	};
};

export function wireJudge(deps: JudgeDeps): Judge {
	const { kept, folder, learned, keeper, flows, holds, now } = deps;
	const { status, documents, archive } = deps;
	const log = drizzleNoteLog(deps.db);
	return {
		listKeptNotes: listKeptNotes({ kept: kept.listKeptLearnings, log, now }),
		listRetiredNotes: listRetiredNotes({
			retired: kept.listRetiredLearnings,
			log,
		}),
		listTrialNotes: listTrialNotes({ status, documents, archive, log, now }),
		readLearned: readLearned({
			log,
			retired: kept.listRetiredLearnings,
			learned,
			now,
		}),
		readNoteRecords: readNoteRecords({ log, now }),
		judging: ({ runs, compare }) => ({
			judgeRunNotes: judgeRunNotes({
				runs,
				learned,
				folder,
				log,
				compare,
				keep: kept.keepTrialNote,
				retire: kept.retireNoteByRule,
				holds,
				now,
			}),
			correctNotes: correctNotes({
				runs,
				learned,
				folder,
				log,
				keeper,
				uses: kept.noteUses,
				flows,
				holds,
				now,
			}),
			tidyNotes: tidyNotes({
				runs,
				learned,
				folder,
				log,
				keeper,
				kept: kept.listKeptLearnings,
				retire: kept.retireNoteByRule,
				flows,
				holds,
				now,
			}),
		}),
	};
}
