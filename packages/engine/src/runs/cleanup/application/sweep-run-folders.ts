import { type KnownRun, knownRun } from "../domain/run-files";
import { cleanupTime, lastChangeCleanupTime } from "../domain/safety";
import type {
	CleanupGround,
	CleanupRuns,
	RemovalLog,
	RunFolderFiles,
} from "./ports";

export type SweepRunFoldersPorts = {
	folders: Pick<RunFolderFiles, "runIds" | "lastChange" | "remove" | "path">;
	runs: Pick<CleanupRuns, "runRow" | "runState" | "flowUnread" | "isActive">;
	ground: CleanupGround;
	removalLog: Pick<RemovalLog, "removed">;
};

export type RunFilesSweep = { removed: string[]; kept: number };

export const sweepRunFolders =
	(ports: SweepRunFoldersPorts) => async (): Promise<RunFilesSweep> => {
		const { folders } = ports;

		async function due(
			runId: string,
			run: KnownRun | null,
			afterDays: number,
			now: number,
		): Promise<boolean> {
			if (run) return !run.keeps && cleanupTime(run, afterDays) <= now;
			const changed = await folders.lastChange(runId);
			return (
				changed !== null && lastChangeCleanupTime(changed, afterDays) <= now
			);
		}

		const result: RunFilesSweep = { removed: [], kept: 0 };
		const { cleanUpRuns, cleanUpAfterDays } = ports.ground.settings();
		if (!cleanUpRuns) return result;
		const now = ports.ground.now();
		for (const runId of await folders.runIds()) {
			try {
				const run = await knownRun(runId, ports.runs);
				if (!(await due(runId, run, cleanUpAfterDays, now))) continue;
				await folders.remove(runId);
				result.removed.push(runId);
				if (run) {
					await ports.removalLog.removed({
						projectId: run.projectId,
						runId,
						worktreePath: folders.path(runId),
						branches: [],
					});
				}
			} catch (error) {
				result.kept++;
				console.warn(
					`[cleanup] kept the folder of run ${runId}:`,
					error instanceof Error ? error.message : error,
				);
			}
		}
		return result;
	};
