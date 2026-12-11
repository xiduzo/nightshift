import type { Database } from "@nightshift/db";
import { event, run, runFacts } from "@nightshift/db/schema";
import {
	and,
	asc,
	eq,
	gt,
	inArray,
	isNotNull,
	isNull,
	notExists,
	or,
	sql,
} from "drizzle-orm";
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
import type { RunStatus } from "../../../../run-status";
import type { OpenWork } from "../../application/ports";
import { LIFECYCLE_EVENT_TYPES } from "../../domain/lifecycle-events";

type CloseDeps = Parameters<typeof closeOpenWork>[0];

const OPEN_STATUSES = [
	"running",
	"waiting",
	"sleeping",
] as const satisfies readonly RunStatus[];

const typeOutsideIndexes = sql`+${event.type}`;

function withoutFacts(db: Database) {
	return notExists(
		db
			.select({ id: runFacts.runId })
			.from(runFacts)
			.where(eq(runFacts.runId, run.id)),
	);
}

export type DrizzleOpenWorkDeps = Omit<CloseDeps, "holds"> & {
	db: Database;
	runHolds: RunHolds;
};

export function drizzleOpenWork(deps: DrizzleOpenWorkDeps): OpenWork {
	const { db, log } = deps;
	return {
		pruneCheckpoints: () => pruneCheckpoints(db),
		async openHere() {
			const self = await log.walkerId();
			const mayBeOpen = db
				.select({ id: runFacts.runId })
				.from(runFacts)
				.where(
					or(
						isNull(runFacts.openParts),
						gt(runFacts.openParts, 0),
						inArray(runFacts.status, [...OPEN_STATUSES]),
					),
				);
			const filled = (await log.withoutFacts()).length === 0;
			const openHere = db
				.select({ id: run.id })
				.from(run)
				.where(
					and(
						eq(run.walkerId, self),
						or(
							inArray(run.id, mayBeOpen),
							filled ? undefined : withoutFacts(db),
						),
					),
				);
			const rows = await db
				.select()
				.from(event)
				.where(
					and(
						isNotNull(event.runId),
						inArray(event.runId, openHere),
						inArray(typeOutsideIndexes, [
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
		async notContinued(runId, reason) {
			const { end } = await log.state(runId);
			if (end?.status !== "interrupted") return;
			await log.append({
				type: "RunEnded",
				runId,
				payload: {
					status: "interrupted",
					reason,
					endReason: end.endReason,
					again: true,
				},
			});
			deps.bus.publish(runId, { kind: "status-changed" });
		},
		letGo: (runId) => deps.runHolds.notContinuing(runId),
	};
}
