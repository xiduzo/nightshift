import type { Database } from "@nightshift/db";
import { event } from "@nightshift/db/schema";
import { and, asc, gt, inArray } from "drizzle-orm";
import { type LoggedEvent, parseEventRow, type RunLog } from "../../../../log";
import type { HeldStartLog } from "../../application/ports";
import {
	type HeldStartFact,
	heldInputOf,
	openHeldStarts,
} from "../../domain/held-start";

export type DrizzleHeldStartLogDeps = {
	db: Database;
	log: Pick<RunLog, "append">;
};

const TYPES = ["StartHeld", "HeldStartMoved", "HeldStartEnded"] as const;

function factOf(e: LoggedEvent, spaceId: string): HeldStartFact | null {
	if (e.type === "StartHeld") {
		const { input, startedBy: _startedBy, ...rest } = e.payload;
		return {
			kind: "held",
			...rest,
			spaceId,
			input: heldInputOf(input).input,
			startedBy: e.payload.startedBy,
			trigger: e.payload.trigger ?? null,
		};
	}
	if (e.type === "HeldStartMoved") {
		const { holdId, startAt, share } = e.payload;
		return { kind: "moved", holdId, startAt, share };
	}
	if (e.type === "HeldStartEnded") {
		const { holdId, how, runId, error } = e.payload;
		return { kind: "ended", holdId, how, runId, error };
	}
	return null;
}

export function drizzleHeldStartLog(
	deps: DrizzleHeldStartLogDeps,
): HeldStartLog {
	const { db, log } = deps;
	const open = openHeldStarts();
	let cursor = 0;

	async function refresh(): Promise<void> {
		const rows = await db
			.select()
			.from(event)
			.where(and(gt(event.seq, cursor), inArray(event.type, [...TYPES])))
			.orderBy(asc(event.seq));
		for (const row of rows) {
			cursor = Math.max(cursor, row.seq);
			const fact = factOf(parseEventRow(row), row.spaceId);
			if (fact) open.apply(fact);
		}
	}

	return {
		async open() {
			await refresh();
			return open.list();
		},
		async held(start) {
			const { spaceId: _spaceId, ...payload } = start;
			await log.append({ type: "StartHeld", payload });
			await refresh();
		},
		async moved(move) {
			await log.append({ type: "HeldStartMoved", payload: move });
			await refresh();
		},
		async ended(end) {
			await log.append({ type: "HeldStartEnded", payload: end });
			await refresh();
		},
	};
}
