import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import { knownRun, NO_FILES, type RunFiles } from "../domain/run-files";
import { cleanupTime } from "../domain/safety";
import type {
	CleanupGround,
	CleanupRuns,
	RemovalLog,
	RunFolderFiles,
} from "./ports";

export type ListRunFilesPorts = {
	access: Pick<Access, "openRun">;
	runs: Pick<CleanupRuns, "runRow" | "runState" | "flowUnread" | "isActive">;
	folders: Pick<RunFolderFiles, "list">;
	removalLog: Pick<RemovalLog, "removals">;
	ground: Pick<CleanupGround, "settings">;
};

export type ListRunFiles = { runId: string; spaceId?: string };

export const listRunFiles =
	(ports: ListRunFilesPorts) =>
	async (actor: Actor, request: ListRunFiles): Promise<RunFiles> => {
		const { runId, spaceId } = request;
		await ports.access.openRun(actor, { runId, spaceId });
		const run = await knownRun(runId, ports.runs);
		if (!run?.runFolder) return NO_FILES;
		const listed = await ports.folders.list(runId);
		if (!listed) {
			const removals = await ports.removalLog.removals(run.projectId);
			const last = removals.findLast((removal) => removal.runId === run.id);
			return {
				...NO_FILES,
				removed: last ? { at: last.at } : null,
			};
		}
		const { cleanUpRuns, cleanUpAfterDays } = ports.ground.settings();
		return {
			here: true,
			files: listed.files,
			more: listed.more,
			cleanupAt:
				cleanUpRuns && !run.keeps ? cleanupTime(run, cleanUpAfterDays) : null,
			removed: null,
		};
	};
