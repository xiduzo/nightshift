import type { Database } from "@nightshift/db";
import { event, scheduleBook } from "@nightshift/db/schema";
import { and, asc, desc, eq, gt, inArray, sql } from "drizzle-orm";
import {
	type EngineEventType,
	type LoggedEvent,
	parseEventRow,
	type RunLog,
} from "../../../log";
import type { ScheduleLog } from "../../application/ports";
import {
	createScheduleHistories,
	type ScheduleBookState,
	type ScheduleFact,
	type ScheduleHistoryBook,
} from "../../domain/schedule-history";
import {
	deliveryOf,
	type WebhookDelivery,
} from "../../domain/webhook-delivery";

export type DrizzleScheduleLogDeps = {
	db: Database;
	log: Pick<RunLog, "append">;
};

const SCHEDULE_EVENT_TYPES = [
	"RunStarted",
	"ScheduleFired",
	"ScheduleSkipped",
	"ScheduleHeld",
	"StartHeld",
	"HeldStartEnded",
] as const satisfies readonly EngineEventType[];

function factOf(e: LoggedEvent): ScheduleFact | null {
	if (e.type === "RunStarted") {
		const trigger = e.payload.trigger;
		if (trigger?.kind !== "schedule" || !e.runId) return null;
		return {
			kind: "run-started",
			projectId: e.payload.projectId,
			scheduleId: trigger.scheduleId,
			at: trigger.at,
			runId: e.runId,
		};
	}
	if (e.type === "ScheduleFired") {
		const { projectId, scheduleId, at, runId, error } = e.payload;
		return { kind: "fired", projectId, scheduleId, at, runId, error };
	}
	if (e.type === "ScheduleSkipped") {
		const { projectId, scheduleId, at, reason, runId } = e.payload;
		return {
			kind: "skipped",
			projectId,
			scheduleId,
			at,
			reason,
			runId: runId ?? null,
		};
	}
	if (e.type === "ScheduleHeld") {
		return { kind: "held", ...e.payload };
	}
	if (e.type === "StartHeld") {
		const { holdId, projectId, trigger } = e.payload;
		if (trigger?.kind !== "schedule") return null;
		const { scheduleId, at } = trigger;
		return { kind: "held", projectId, scheduleId, at, holdId };
	}
	if (e.type === "HeldStartEnded") {
		const { holdId, runId, error } = e.payload;
		return { kind: "hold-ended", holdId, runId, error };
	}
	return null;
}

export function drizzleScheduleLog(deps: DrizzleScheduleLogDeps): ScheduleLog {
	const { db, log } = deps;
	let cursor = 0;
	let opened: Promise<ScheduleHistoryBook> | undefined;

	async function open(): Promise<ScheduleHistoryBook> {
		const [saved] = await db.select().from(scheduleBook);
		if (!saved) return createScheduleHistories();
		cursor = saved.through;
		return createScheduleHistories(JSON.parse(saved.book) as ScheduleBookState);
	}

	const book = () => {
		opened ??= open().catch((error: unknown) => {
			opened = undefined;
			throw error;
		});
		return opened;
	};

	async function refresh(): Promise<ScheduleHistoryBook> {
		const histories = await book();
		const rows = await db
			.select()
			.from(event)
			.where(
				and(
					gt(event.seq, cursor),
					inArray(event.type, [...SCHEDULE_EVENT_TYPES]),
				),
			)
			.orderBy(asc(event.seq));
		for (const row of rows) {
			cursor = Math.max(cursor, row.seq);
			const fact = factOf(parseEventRow(row));
			if (fact) histories.apply(fact);
		}
		if (rows.length === 0) return histories;
		const saved = { through: cursor, book: JSON.stringify(histories.state()) };
		await db
			.insert(scheduleBook)
			.values({ id: 1, ...saved })
			.onConflictDoUpdate({ target: scheduleBook.id, set: saved });
		return histories;
	}

	return {
		histories: refresh,

		async fired(fact) {
			const { projectId, scheduleId, at, runId, error } = fact;
			await log.append({
				type: "ScheduleFired",
				payload: { projectId, scheduleId, at, runId, error },
			});
			(await book()).apply({ kind: "fired", ...fact });
		},

		async skipped(fact) {
			const { projectId, scheduleId, at, reason, runId } = fact;
			await log.append({
				type: "ScheduleSkipped",
				payload: { projectId, scheduleId, at, reason, runId },
			});
			(await book()).apply({ kind: "skipped", ...fact });
		},

		async held(fact) {
			const { projectId, scheduleId, at, holdId } = fact;
			await log.append({
				type: "ScheduleHeld",
				payload: { projectId, scheduleId, at, holdId },
			});
			(await book()).apply({ kind: "held", ...fact });
		},

		async received(fact) {
			const { projectId, scheduleId, at, result, runId, woke, signal, error } =
				fact;
			await log.append({
				type: "WebhookReceived",
				payload: {
					projectId,
					scheduleId,
					at,
					result,
					runId,
					woke,
					signal,
					error,
				},
			});
		},

		async deliveries(projectId, scheduleId, limit) {
			const rows = await db
				.select()
				.from(event)
				.where(
					and(
						eq(event.type, "WebhookReceived"),
						sql`json_extract(${event.payload}, '$.projectId') = ${projectId}`,
						sql`json_extract(${event.payload}, '$.scheduleId') = ${scheduleId}`,
					),
				)
				.orderBy(desc(event.seq))
				.limit(limit);
			const logged: WebhookDelivery[] = [];
			for (const row of rows) {
				const e = parseEventRow(row);
				if (e.type !== "WebhookReceived") continue;
				logged.push(deliveryOf(e.payload));
			}
			return logged;
		},
	};
}
