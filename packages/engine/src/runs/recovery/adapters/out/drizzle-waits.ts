import type { Database } from "@nightshift/db";
import { event, run } from "@nightshift/db/schema";
import { and, eq, sql } from "drizzle-orm";
import { type RunLog, type RunState, runIdsWalkedBy } from "../../../../log";
import type { Waits } from "../../application/ports";

export type DrizzleWaitsDeps = {
	db: Database;
	log: Pick<RunLog, "walkerId" | "derive">;
};

const sleepOf = (state: RunState) => state.sleep;

export function drizzleWaits(deps: DrizzleWaitsDeps): Waits {
	const { db, log } = deps;
	return {
		async sleeping() {
			const self = await log.walkerId();
			return log.derive(await runIdsWalkedBy(db, self), sleepOf);
		},
		async waitedFor(projectId, signal) {
			const walkerId = await log.walkerId();
			const rows = await db
				.selectDistinct({ runId: event.runId })
				.from(event)
				.innerJoin(run, eq(run.id, event.runId))
				.where(
					and(
						eq(event.type, "WaitStarted"),
						eq(run.projectId, projectId),
						eq(run.walkerId, walkerId),
						sql`json_extract(${event.payload}, '$.signal') = ${signal}`,
					),
				);
			return rows.flatMap((row) => (row.runId ? [row.runId] : []));
		},
	};
}
