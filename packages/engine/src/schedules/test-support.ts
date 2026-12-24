import { event, project } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { asc, inArray } from "drizzle-orm";
import { type EnginePayloads, type LoggedEvent, parseEventRow } from "../log";
import { appendEvent } from "../testing/append-event";
import { insertRunRows } from "../testing/run-rows";
import { localSpaceId } from "../testing/test-support";
import { drizzleScheduleLog } from "./adapters/out/drizzle-schedule-log";
import { inMemorySchedulePorts } from "./adapters/out/in-memory-neighbours";
import type { ScheduleFact } from "./domain/schedule-history";
import type { WebhookReceivedFact } from "./domain/webhook-delivery";

type WrittenFact = Exclude<ScheduleFact, { kind: "hold-ended" }>;

type RunStartedFact = {
	projectId: string;
	scheduleId: string;
	at: number;
	runId: string;
};

export async function scheduleGround() {
	const db = await migratedDb();
	const spaceId = await localSpaceId(db);
	await db.insert(project).values(
		["project-1", "project-2", "project-3"].map((id) => ({
			id,
			spaceId,
			name: id,
			folder: false,
		})),
	);
	const log = {
		append: (input: Parameters<typeof appendEvent>[1]) =>
			appendEvent(db, input, "here"),
	};
	async function logged(
		...types: LoggedEvent["type"][]
	): Promise<LoggedEvent[]> {
		const rows = await db
			.select()
			.from(event)
			.where(inArray(event.type, types))
			.orderBy(asc(event.seq));
		return rows.map(parseEventRow);
	}
	return {
		deps: { db, log },
		logged,
		async runStarted(fact: RunStartedFact) {
			const { projectId, scheduleId, at, runId } = fact;
			await insertRunRows(db, {
				id: runId,
				spaceId,
				projectId,
				flow: "{}",
				title: "night",
				worktreePath: "",
				branch: `nightshift/${runId}`,
				baseRef: "main",
				walkerId: "here",
				deviceId: "here",
				deviceNames: JSON.stringify({ here: "Mac" }),
			});
			await log.append({
				runId,
				type: "RunStarted",
				payload: {
					projectId,
					flowName: "night",
					title: "night",
					start: "work",
					stopAt: null,
					inputs: {},
					trigger: { kind: "schedule", scheduleId, at },
				} satisfies EnginePayloads["RunStarted"],
			});
		},
	};
}

export async function schedulePorts(at: number) {
	const { deps, logged, runStarted } = await scheduleGround();
	const ports = inMemorySchedulePorts(at);
	ports.runs.tellsEnds(async (payload) => {
		await deps.log.append({ type: "HeldStartEnded", payload });
	});
	return {
		...ports,
		log: drizzleScheduleLog(deps),
		openLog: () => drizzleScheduleLog(deps),
		runStarted,
		async facts(): Promise<WrittenFact[]> {
			const events = await logged(
				"RunStarted",
				"ScheduleFired",
				"ScheduleSkipped",
				"ScheduleHeld",
			);
			return events.flatMap((e): WrittenFact[] => {
				if (e.type === "ScheduleHeld") return [{ kind: "held", ...e.payload }];
				if (e.type === "ScheduleFired") {
					const { projectId, scheduleId, at, runId, error } = e.payload;
					return [{ kind: "fired", projectId, scheduleId, at, runId, error }];
				}
				if (e.type === "ScheduleSkipped") {
					const { projectId, scheduleId, at, reason, runId } = e.payload;
					return [
						{
							kind: "skipped",
							projectId,
							scheduleId,
							at,
							reason,
							runId: runId ?? null,
						},
					];
				}
				if (e.type !== "RunStarted") return [];
				const { projectId, trigger } = e.payload;
				if (trigger?.kind !== "schedule" || !e.runId) return [];
				const { scheduleId, at } = trigger;
				return [
					{ kind: "run-started", projectId, scheduleId, at, runId: e.runId },
				];
			});
		},
		async webhooks(): Promise<WebhookReceivedFact[]> {
			return (await logged("WebhookReceived")).flatMap((e) =>
				e.type === "WebhookReceived"
					? [e.payload as unknown as WebhookReceivedFact]
					: [],
			);
		},
	};
}
