import type { Database } from "@nightshift/db";
import { event, project, run, walkerTop } from "@nightshift/db/schema";
import { asDate, type Instant, instant } from "@nightshift/time";
import { sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { EngineEventType, EventInput, LoggedEvent } from "../events";

export type EventWrites = {
	before?: readonly BatchItem<"sqlite">[];
	after?: readonly BatchItem<"sqlite">[];
};

export function lastWalkerSeqOf(walkerId: string) {
	return sql<number>`max((select coalesce(max(${event.walkerSeq}), 0) from ${event} where ${event.walkerId} = ${walkerId}), coalesce((select ${walkerTop.walkerSeq} from ${walkerTop} where ${walkerTop.walkerId} = ${walkerId}), 0))`;
}

export async function appendEventRow<T extends EngineEventType>(
	db: Database,
	input: EventInput<T>,
	walkerId: string,
	at: Instant,
	writes: EventWrites = {},
): Promise<typeof event.$inferSelect> {
	const insert = db
		.insert(event)
		.values({
			runId: input.runId ?? null,
			stepId: input.stepId ?? null,
			sessionId: input.sessionId ?? null,
			type: input.type,
			payload: JSON.stringify(input.payload),
			spaceId: spaceOf(input),
			at: asDate(at),
			walkerId,
			walkerSeq: sql`${lastWalkerSeqOf(walkerId)} + 1`,
		})
		.returning();
	const before = writes.before ?? [];
	const after = writes.after ?? [];
	const [row] =
		before.length === 0 && after.length === 0
			? await insert
			: ((
					await db.batch([...before, insert, ...after] as unknown as [
						BatchItem<"sqlite">,
						...BatchItem<"sqlite">[],
					])
				)[before.length] as (typeof event.$inferSelect)[]);
	if (!row) throw new Error(`Could not append ${input.type}.`);
	return row;
}

function spaceOf(input: EventInput<EngineEventType>) {
	if (input.runId) {
		return sql`(select ${run.spaceId} from ${run} where ${run.id} = ${input.runId})`;
	}
	if (input.spaceId) return input.spaceId;
	const projectId = (input.payload as { projectId?: unknown }).projectId;
	if (typeof projectId !== "string") {
		throw new Error(
			`${input.type} names no run, no project and no Space: its Space is unknown.`,
		);
	}
	return sql`(select ${project.spaceId} from ${project} where ${project.id} = ${projectId})`;
}

export type LandedEvent = LoggedEvent & {
	spaceId: string;
	walkerId: string;
	walkerSeq: number;
};

export function landedEvent(
	row: typeof event.$inferSelect,
	logged: LoggedEvent,
): LandedEvent {
	return {
		...logged,
		spaceId: row.spaceId,
		walkerId: row.walkerId,
		walkerSeq: row.walkerSeq,
	};
}

export function parseEventRow(row: typeof event.$inferSelect): LoggedEvent {
	const payload = JSON.parse(row.payload);
	if (payload?.scope && typeof payload.scope.parentStepId !== "string") {
		payload.scope = null;
	}
	return {
		seq: row.seq,
		runId: row.runId,
		stepId: row.stepId,
		sessionId: row.sessionId,
		type: row.type,
		payload,
		at: instant(row.at),
	} as LoggedEvent;
}
