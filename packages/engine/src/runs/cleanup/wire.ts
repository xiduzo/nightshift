import type { Database } from "@nightshift/db";
import type { Access } from "../../access";
import { createSpaceArchive } from "../../archive";
import { createRunBranches, type Git, keptRefsOf } from "../../git";
import type { RunLog } from "../../log";
import type { RunFolders } from "../../run-folders";
import { startCleanupJob } from "./adapters/in/cleanup-timer";
import { drizzleRemovalLog } from "./adapters/out/drizzle-removal-log";
import { drizzleRunHistoryStore } from "./adapters/out/drizzle-run-history-store";
import { nodeRunHistoryFiles } from "./adapters/out/node-run-history-files";
import { keptWorkGone } from "./application/kept-work-gone";
import { listRunFiles } from "./application/list-run-files";
import type {
	CleanupGround,
	CleanupProjects,
	CleanupRuns,
	UnsentRuns,
} from "./application/ports";
import { readRunFile } from "./application/read-run-file";
import { sweepRunCopies } from "./application/sweep-run-copies";
import { sweepRunFolders } from "./application/sweep-run-folders";
import { sweepRunHistory } from "./application/sweep-run-history";

export type CleanupDeps = {
	access: Pick<Access, "openRun">;
	runs: CleanupRuns;
	projects: CleanupProjects;
	ground: CleanupGround;
	db: Database;
	log: Pick<RunLog, "append">;
	git: Git;
	folders: RunFolders;
	dataDir: string;
	unsentRuns: UnsentRuns;
	timer: {
		ready: Promise<unknown>;
		signal: AbortSignal;
		delayMs?: number;
		everyMs?: number;
		swept?: () => void;
	};
};

export type Cleanup = {
	sweepRunCopies: ReturnType<typeof sweepRunCopies>;
	sweepRunFolders: ReturnType<typeof sweepRunFolders>;
	listRunFiles: ReturnType<typeof listRunFiles>;
	readRunFile: ReturnType<typeof readRunFile>;
	keptWorkGone: ReturnType<typeof keptWorkGone>;
};

export function wireCleanup(deps: CleanupDeps): Cleanup {
	const ports = {
		access: deps.access,
		runs: deps.runs,
		projects: deps.projects,
		ground: deps.ground,
		branches: { ...createRunBranches(deps.git), keptRefs: keptRefsOf },
		folders: deps.folders,
		removalLog: drizzleRemovalLog({ db: deps.db, log: deps.log }),
		runHistoryStore: drizzleRunHistoryStore(deps.db),
		runHistoryFiles: nodeRunHistoryFiles({
			dataDir: deps.dataDir,
			archive: createSpaceArchive(deps.dataDir).here,
		}),
		unsentRuns: deps.unsentRuns,
	};
	const cleanup: Cleanup = {
		sweepRunCopies: sweepRunCopies(ports),
		sweepRunFolders: sweepRunFolders(ports),
		listRunFiles: listRunFiles(ports),
		readRunFile: readRunFile(ports),
		keptWorkGone: keptWorkGone(ports),
	};
	const { timer } = deps;
	startCleanupJob({
		sweeps: {
			"run copies": cleanup.sweepRunCopies,
			"run folders": cleanup.sweepRunFolders,
			"run history": sweepRunHistory(ports),
		},
		ready: timer.ready,
		signal: timer.signal,
		...(timer.delayMs !== undefined ? { delayMs: timer.delayMs } : {}),
		...(timer.everyMs !== undefined ? { everyMs: timer.everyMs } : {}),
		...(timer.swept ? { swept: timer.swept } : {}),
	});
	return cleanup;
}
