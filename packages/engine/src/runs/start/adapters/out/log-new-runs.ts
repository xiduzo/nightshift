import type { Database } from "@nightshift/db";
import { run } from "@nightshift/db/schema";
import { Refusal } from "@nightshift/refusal";
import { eq } from "drizzle-orm";
import {
	planColumns,
	type RunLog,
	runRowInserts,
	selectRunRows,
} from "../../../../log";
import type { NewRuns } from "../../application/ports";

export type LogNewRunsDeps = {
	db: Database;
	log: Pick<RunLog, "append" | "row" | "state">;
};

export function logNewRuns(deps: LogNewRunsDeps): NewRuns {
	const { db, log } = deps;
	return {
		async started(started) {
			await log.append(
				{ type: "RunStarted", runId: started.id, payload: started.started },
				{
					before: [
						...runRowInserts(db, [
							{
								id: started.id,
								spaceId: started.spaceId,
								projectId: started.projectId,
								flowName: started.flowName,
								flow: JSON.stringify(started.flow),
								bodyFlows: JSON.stringify(started.calledFlows),
								flowRevision: started.flowRevision,
								bodyFlowRevisions: JSON.stringify(started.calledFlowRevisions),
								title: started.title,
								worktreePath: started.worktreePath,
								branch: started.branch,
								baseRef: started.baseRef,
								walkerId: started.walkerId,
								...planColumns(started.plan),
							},
						]),
					],
				},
			);
			const [row] = await selectRunRows(db).where(eq(run.id, started.id));
			if (!row) throw new Error("Could not create the run.");
			return row;
		},
		async pinned(runId) {
			const row = await log.row(runId).catch((error: unknown) => {
				if (error instanceof Refusal && error.kind === "not-found") return null;
				throw error;
			});
			if (row === null) return null;
			return { run: row, state: await log.state(runId) };
		},
	};
}
