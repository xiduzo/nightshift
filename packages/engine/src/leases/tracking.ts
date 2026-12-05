import type { Database } from "@nightshift/db";
import { run, runFacts } from "@nightshift/db/schema";
import { and, eq, inArray, notExists, or } from "drizzle-orm";
import type { Hold, RunLog, RunState } from "../log";
import type { RunStatus } from "../run-status";
import type { LeaseKeeper } from "./keeper";

const HOLDING_STATUSES = [
	"running",
	"waiting",
	"sleeping",
	"interrupted",
] as const satisfies readonly RunStatus[];

function heldLeases(state: RunState): readonly Hold[] {
	const { end } = state;
	if (!end) return state.holds;
	return end.status === "interrupted" ? state.endedHolding : [];
}

export async function trackHeldLeases(deps: {
	db: Database;
	log: Pick<RunLog, "walkerId" | "derive">;
	keeper: Pick<LeaseKeeper, "track">;
}): Promise<void> {
	const self = await deps.log.walkerId();
	const { db } = deps;
	const mayHold = db
		.select({ id: runFacts.runId })
		.from(runFacts)
		.where(inArray(runFacts.status, [...HOLDING_STATUSES]));
	const withoutFacts = notExists(
		db
			.select({ id: runFacts.runId })
			.from(runFacts)
			.where(eq(runFacts.runId, run.id)),
	);
	const rows = await db
		.select({ runId: run.id, spaceId: run.spaceId })
		.from(run)
		.where(
			and(eq(run.walkerId, self), or(inArray(run.id, mayHold), withoutFacts)),
		);
	const held = await deps.log.derive(
		rows.map((row) => row.runId),
		heldLeases,
	);
	for (const row of rows) {
		const leases = (held.get(row.runId) ?? []).filter(
			(hold) => hold.kind === "lease",
		);
		deps.keeper.track(
			row.runId,
			row.spaceId,
			leases.map((hold) => hold.name),
		);
	}
}

export async function leasesLost(
	deps: { log: Pick<RunLog, "state" | "append"> },
	runId: string,
	names: readonly string[],
): Promise<void> {
	const state = await deps.log.state(runId);
	if (state.end) return;
	for (const hold of state.holds) {
		if (hold.kind !== "lease" || !names.includes(hold.name)) continue;
		await deps.log.append({
			type: "LeaseReleased",
			runId,
			payload: { name: hold.name, why: "expired" },
		});
	}
}
