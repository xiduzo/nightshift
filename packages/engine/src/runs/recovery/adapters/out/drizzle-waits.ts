import type { Database } from "@nightshift/db";
import { event, run, runFacts } from "@nightshift/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { RunLog, RunState } from "../../../../log";
import type { Waits } from "../../application/ports";

export type DrizzleWaitsDeps = {
	db: Database;
	log: Pick<RunLog, "walkerId" | "derive" | "filled">;
};

const sleepOf = (state: RunState) => state.sleep;

const MAY_SLEEP = ["sleeping", "waiting"];

export function drizzleWaits(deps: DrizzleWaitsDeps): Waits {
	const { db, log } = deps;
	return {
		async sleeping() {
			const self = await log.walkerId();
			await log.filled();
			const rows = await db
				.select({ id: run.id })
				.from(runFacts)
				.innerJoin(run, eq(run.id, runFacts.runId))
				.where(
					and(inArray(runFacts.status, MAY_SLEEP), eq(run.walkerId, self)),
				);
			const sleeps = await log.derive(
				rows.map((row) => row.id),
				sleepOf,
			);
			return new Map(
				[...sleeps].flatMap(([runId, sleep]) =>
					sleep ? [[runId, sleep] as const] : [],
				),
			);
		},
		async waitedFor(projectId, signal) {
			const walkerId = await log.walkerId();
			await log.filled();
			const rows = await db
				.selectDistinct({ runId: event.runId, walkerId: run.walkerId })
				.from(event)
				.innerJoin(run, eq(run.id, event.runId))
				.innerJoin(runFacts, eq(runFacts.runId, run.id))
				.where(
					and(
						eq(event.type, "WaitStarted"),
						eq(run.projectId, projectId),
						inArray(runFacts.status, MAY_SLEEP),
						sql`json_extract(${event.payload}, '$.signal') = ${signal}`,
					),
				);
			return rows.flatMap((row) =>
				row.runId
					? [{ runId: row.runId, here: row.walkerId === walkerId }]
					: [],
			);
		},
	};
}
