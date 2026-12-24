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

export function tickTimes(startedAt: number) {
	let now = startedAt;
	let pending: { ring(): void; at: number }[] = [];
	const waits: number[] = [];

	function next(): { ring(): void; at: number } | null {
		return pending.toSorted((a, b) => a.at - b.at)[0] ?? null;
	}

	function ringNext(): void {
		const timer = next();
		if (!timer) throw new Error("No timer waits.");
		pending = pending.filter((other) => other !== timer);
		timer.ring();
	}

	return {
		clock: () => now,
		timer(ring: () => void, ms: number): () => void {
			const timer = { ring, at: now + ms };
			waits.push(ms);
			pending.push(timer);
			return () => {
				pending = pending.filter((other) => other !== timer);
			};
		},
		waits,
		timers: () => pending.length,
		set(at: number): void {
			now = at;
		},
		async runTo(at: number, looked: () => Promise<void>): Promise<void> {
			await looked();
			for (let timer = next(); timer && timer.at <= at; timer = next()) {
				now = Math.max(now, timer.at);
				ringNext();
				await looked();
			}
			now = Math.max(now, at);
		},
		async ringEarly(ms: number, looked: () => Promise<void>): Promise<void> {
			await looked();
			const timer = next();
			if (!timer) throw new Error("No timer waits.");
			now = timer.at - ms;
			ringNext();
			await looked();
		},
	};
}
