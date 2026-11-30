import type { Database } from "@nightshift/db";
import { type RunLog, worktreeRemovals } from "../../../../log";
import type { RemovalLog } from "../../application/ports";

export function drizzleRemovals(db: Database): Pick<RemovalLog, "removals"> {
	return {
		async removals(projectId) {
			const removals = await worktreeRemovals(db, projectId);
			return removals.map((removal) => ({
				at: removal.at,
				runId: removal.payload.runId,
				kept: (removal.payload.kept?.length ?? 0) > 0,
				expired: (removal.payload.expired?.length ?? 0) > 0,
				copy: removal.payload.worktreePath !== null,
			}));
		},
	};
}

export function drizzleRemovalLog(deps: {
	db: Database;
	log: Pick<RunLog, "append">;
}): RemovalLog {
	return {
		async removed(removal) {
			await deps.log.append({ type: "WorktreeRemoved", payload: removal });
		},
		...drizzleRemovals(deps.db),
	};
}
