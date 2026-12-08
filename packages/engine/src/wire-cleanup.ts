import type { Database } from "@nightshift/db";
import type { Access } from "./access";
import type { EngineInternals } from "./engine";
import type { Git } from "./git";
import type { Runner } from "./graph";
import { getRunRow, type RunLog } from "./log";
import type { Peers } from "./peers";
import type { Projects } from "./projects";
import { DAY_RANGES, runUnread } from "./read";
import type { RunFolders } from "./run-folders";
import type { Views } from "./runs";
import { type Cleanup, wireCleanup } from "./runs";

export function wireEngineCleanup(deps: {
	db: Database;
	log: RunLog;
	git: Git;
	access: Pick<Access, "openRun">;
	projects: Pick<Projects, "list">;
	views: { reads: Pick<Views["reads"], "listRuns" | "runStatus"> };
	runner: Pick<Runner, "isActive" | "anyActive">;
	folders: RunFolders;
	now(): number;
	dataDir: string;
	unsentRuns: Peers["runs"]["unsent"];
	settings(): {
		cleanUpRuns: boolean;
		cleanUpAfterDays: number;
		runsToKeepPerFlow: number;
		host: boolean;
	};
	ready: Promise<unknown>;
	signal: AbortSignal;
	internals: Pick<
		EngineInternals,
		"cleanupDelayMs" | "cleanupEveryMs" | "cleanupSwept"
	>;
}): {
	runFiles: Pick<Cleanup, "listRunFiles" | "readRunFile">;
	keptWorkGone: Cleanup["keptWorkGone"];
} {
	const { db, log, views, runner, internals } = deps;
	const cleanup = wireCleanup({
		access: deps.access,
		runs: {
			listRuns: views.reads.listRuns,
			runStatus: views.reads.runStatus,
			runRow: (runId) => getRunRow(db, runId),
			runState: (runId) => log.state(runId),
			flowUnread: async (runId) =>
				runUnread(await getRunRow(db, runId)) !== null,
			isActive: (runId) => runner.isActive(runId),
			anyActive: () => runner.anyActive(),
		},
		projects: deps.projects,
		ground: { now: deps.now, settings: deps.settings, viewRanges: DAY_RANGES },
		db,
		log,
		git: deps.git,
		folders: deps.folders,
		dataDir: deps.dataDir,
		unsentRuns: { unsent: deps.unsentRuns },
		timer: {
			ready: deps.ready,
			signal: deps.signal,
			...(internals.cleanupDelayMs !== undefined
				? { delayMs: internals.cleanupDelayMs }
				: {}),
			...(internals.cleanupEveryMs !== undefined
				? { everyMs: internals.cleanupEveryMs }
				: {}),
			...(internals.cleanupSwept ? { swept: internals.cleanupSwept } : {}),
		},
	});
	return { runFiles: cleanup, keptWorkGone: cleanup.keptWorkGone };
}
