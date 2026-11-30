import type { Database } from "@nightshift/db";
import { event, run } from "@nightshift/db/schema";
import { and, asc, eq, inArray, isNotNull } from "drizzle-orm";
import {
	closeOpenWork,
	pruneCheckpoints,
	type RunHolds,
} from "../../../../graph";
import {
	type EngineEventType,
	groupByRun,
	parseEventRow,
	runsArriving,
} from "../../../../log";
import type { OpenWork } from "../../application/ports";
import { LIFECYCLE_EVENT_TYPES } from "../../domain/lifecycle-events";

type CloseDeps = Parameters<typeof closeOpenWork>[0];

export type DrizzleOpenWorkDeps = Omit<CloseDeps, "holds"> & {
	db: Database;
	runHolds: RunHolds;
};

export function drizzleOpenWork(deps: DrizzleOpenWorkDeps): OpenWork {
	const { db, log } = deps;
	return {
		pruneCheckpoints: () => pruneCheckpoints(db),
		async walkedHere() {
			const self = await log.walkerId();
			const walkedHere = db
				.select({ id: run.id })
				.from(run)
				.where(eq(run.walkerId, self));
			const rows = await db
				.select()
				.from(event)
				.where(
					and(
						isNotNull(event.runId),
						inArray(event.runId, walkedHere),
						inArray(event.type, [
							...LIFECYCLE_EVENT_TYPES,
						] satisfies EngineEventType[]),
					),
				)
				.orderBy(asc(event.seq));
			const arriving = new Set(await runsArriving(db, [self]));
			const byRun = groupByRun(rows.map(parseEventRow));
			for (const runId of arriving) byRun.delete(runId);
			return byRun;
		},
		close: (runId, cut) =>
			closeOpenWork({ ...deps, holds: deps.runHolds }, runId, cut),
		letGo: (runId) => deps.runHolds.notContinuing(runId),
	};
}
