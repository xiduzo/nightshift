import type { Database } from "@nightshift/db";
import {
	agentSession,
	event,
	lgCheckpoint,
	lgWrite,
	notificationDelivery,
	project,
	run,
	runCommand,
	runLease,
	step,
} from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { asDate } from "@nightshift/time";
import { asc, count, eq } from "drizzle-orm";
import { testRunLog } from "../../testing/run-log";
import { insertRunRows } from "../../testing/run-rows";
import { localSpaceId } from "../../testing/test-support";
import { drizzleRemovalLog } from "./adapters/out/drizzle-removal-log";
import { drizzleRunHistoryStore } from "./adapters/out/drizzle-run-history-store";
import { inMemoryCleanupPorts } from "./adapters/out/in-memory-neighbours";
import type { WorktreeRemoved } from "./domain/safety";

export async function cleanupPorts() {
	const db = await migratedDb();
	const spaceId = await localSpaceId(db);
	await db
		.insert(project)
		.values(
			["project-1", "project-2"].map((id) => ({ id, spaceId, name: id })),
		);
	const log = testRunLog(db, { walkerId: "here", dataDir: "/nowhere" });
	return {
		...inMemoryCleanupPorts(),
		removalLog: drizzleRemovalLog({ db, log }),
		async removed(): Promise<WorktreeRemoved[]> {
			const rows = await db
				.select({ payload: event.payload })
				.from(event)
				.where(eq(event.type, "WorktreeRemoved"))
				.orderBy(asc(event.seq));
			return rows.map((row) => JSON.parse(row.payload));
		},
		removedAt: async (at: number) => {
			await db.update(event).set({ at: asDate(at) });
		},
	};
}

export type SeededRun = {
	id: string;
	flowName?: string | null;
	createdAt: number;
	endedAt?: number | null;
	status?: "finished" | "failed" | "stopped" | "waiting" | "sleeping";
	walkerId?: string;
	flow?: string;
};

export async function historySeed(db: Database) {
	const spaceId = await localSpaceId(db);
	await db
		.insert(project)
		.values(
			["project-1", "project-2"].map((id) => ({ id, spaceId, name: id })),
		);
	const seqs = new Map<string, number>();
	const nextSeq = (walkerId: string) => {
		const seq = (seqs.get(walkerId) ?? 0) + 1;
		seqs.set(walkerId, seq);
		return seq;
	};
	const runEvent = (
		seeded: SeededRun,
		type: string,
		at: number,
		payload: object,
		walkerId: string,
	) =>
		db.insert(event).values({
			spaceId,
			runId: seeded.id,
			type,
			payload: JSON.stringify(payload),
			at: asDate(at),
			walkerId,
			walkerSeq: nextSeq(walkerId),
		});

	const rowsOfRun = (id: string) => [
		db.select({ n: count() }).from(run).where(eq(run.id, id)),
		db.select({ n: count() }).from(step).where(eq(step.runId, id)),
		db
			.select({ n: count() })
			.from(agentSession)
			.where(eq(agentSession.runId, id)),
		db.select({ n: count() }).from(event).where(eq(event.runId, id)),
		db.select({ n: count() }).from(runCommand).where(eq(runCommand.runId, id)),
		db
			.select({ n: count() })
			.from(notificationDelivery)
			.where(eq(notificationDelivery.runId, id)),
		db.select({ n: count() }).from(runLease).where(eq(runLease.runId, id)),
		db
			.select({ n: count() })
			.from(lgCheckpoint)
			.where(eq(lgCheckpoint.threadId, id)),
		db.select({ n: count() }).from(lgWrite).where(eq(lgWrite.threadId, id)),
	];

	return {
		async run(seeded: SeededRun) {
			const walkerId = seeded.walkerId ?? "here";
			const stepId = `${seeded.id}-step`;
			await insertRunRows(db, {
				id: seeded.id,
				spaceId,
				projectId: "project-1",
				flowName: seeded.flowName === undefined ? "nightly" : seeded.flowName,
				flow: seeded.flow ?? "{}",
				title: seeded.id,
				worktreePath: "",
				branch: "",
				baseRef: "main",
				walkerId,
				deviceId: walkerId,
				deviceNames: JSON.stringify({ [walkerId]: "Mac" }),
				createdAt: asDate(seeded.createdAt),
			});
			await db.insert(step).values({
				id: stepId,
				spaceId,
				runId: seeded.id,
				nodeId: "build",
				nodeType: "agent",
				visit: 1,
				transcriptPath: "",
				deviceId: walkerId,
			});
			await db.insert(agentSession).values({
				id: `${seeded.id}-session`,
				spaceId,
				runId: seeded.id,
				stepId,
			});
			await db.insert(runCommand).values({
				id: `${seeded.id}-command`,
				spaceId,
				runId: seeded.id,
				walkerId,
				kind: "run.stop",
				payload: "{}",
				personId: "ada",
			});
			await db.insert(notificationDelivery).values({
				personId: "ada",
				key: `${seeded.id}-gate`,
				kind: "gate",
				spaceId,
				runId: seeded.id,
				status: "sent",
			});
			await db.insert(runLease).values({
				spaceId,
				name: `${seeded.id}-lease`,
				runId: seeded.id,
				runTitle: seeded.id,
				walkerId,
				takenAt: asDate(seeded.createdAt),
				expiresAt: asDate(seeded.createdAt),
				ttlMs: 1,
			});
			await db.insert(lgCheckpoint).values({
				threadId: seeded.id,
				checkpointId: "1",
			});
			await db.insert(lgWrite).values({
				threadId: seeded.id,
				checkpointId: "1",
				taskId: "t",
				idx: 0,
				channel: "c",
			});
			await runEvent(seeded, "RunStarted", seeded.createdAt, {}, walkerId);
			const endedAt =
				seeded.endedAt === undefined ? seeded.createdAt : seeded.endedAt;
			if (endedAt !== null) {
				const status = seeded.status ?? "finished";
				await runEvent(
					seeded,
					"RunEnded",
					endedAt,
					{ status, reason: null, endReason: status },
					walkerId,
				);
			}
		},
		async fill(runId: string, bytes: number) {
			const part = 1024 * 1024;
			for (let at = 0; at < bytes; at += part) {
				await runEvent(
					{ id: runId, createdAt: 0 },
					"StepOutput",
					0,
					{ text: "x".repeat(part) },
					"here",
				);
			}
		},
		async walkerMovedOn(walkerId = "here") {
			await db.insert(event).values({
				spaceId,
				runId: null,
				type: "PersonJoined",
				walkerId,
				walkerSeq: nextSeq(walkerId),
			});
		},
		async rowsOf(runId: string): Promise<number> {
			const counts = await Promise.all(rowsOfRun(runId));
			return counts.reduce((sum, [row]) => sum + (row?.n ?? 0), 0);
		},
	};
}

export async function historyPorts() {
	const db = await migratedDb();
	return {
		...inMemoryCleanupPorts(),
		runHistoryStore: drizzleRunHistoryStore(db),
		...(await historySeed(db)),
	};
}
