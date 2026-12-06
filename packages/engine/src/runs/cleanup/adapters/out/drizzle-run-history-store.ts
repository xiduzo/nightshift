import type { Database } from "@nightshift/db";
import {
	agentSession,
	event,
	lgCheckpoint,
	lgWrite,
	notificationDelivery,
	run,
	runCommand,
	runLease,
	step,
} from "@nightshift/db/schema";
import { instant } from "@nightshift/time";
import { and, eq, inArray, max, sql } from "drizzle-orm";
import { forgetUnusedFlowCopies } from "../../../../log";
import type { RunHistoryStore } from "../../application/ports";

const ENDS = ["finished", "stopped", "failed", "interrupted"] as const;
const LIFECYCLE = ["RunStarted", "RunResumed", "RunEnded"] as const;
const CHUNK = 500;
const FORGET_CHUNK = 10;

function chunksOf<T>(items: readonly T[], size = CHUNK): T[][] {
	const chunks: T[][] = [];
	for (let i = 0; i < items.length; i += size) {
		chunks.push(items.slice(i, i + size));
	}
	return chunks;
}

const turn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

const listOf = (values: readonly string[]) =>
	sql.join(
		values.map((value) => sql`${value}`),
		sql`, `,
	);

export function drizzleRunHistoryStore(db: Database): RunHistoryStore {
	async function walkerTails(): Promise<Set<string>> {
		const tails = db
			.select({
				walkerId: event.walkerId,
				last: max(event.walkerSeq).as("last"),
			})
			.from(event)
			.groupBy(event.walkerId)
			.as("tails");
		const rows = await db
			.select({ runId: event.runId })
			.from(event)
			.innerJoin(
				tails,
				and(
					eq(event.walkerId, tails.walkerId),
					eq(event.walkerSeq, tails.last),
				),
			);
		return new Set(rows.flatMap((row) => (row.runId ? [row.runId] : [])));
	}

	return {
		async runs() {
			const lastLifecycle = sql`(select l.seq from ${event} l where l.run_id = ${run.id} and l.type in (${listOf(LIFECYCLE)}) order by l.seq desc limit 1)`;
			const rows = await db
				.select({
					id: run.id,
					projectId: run.projectId,
					flowName: run.flowName,
					createdAt: run.createdAt,
					endedAt: sql<
						number | null
					>`(select e.created_at from ${event} e where e.seq = ${lastLifecycle} and e.type = 'RunEnded' and json_extract(e.payload, '$.status') in (${listOf(ENDS)}))`,
				})
				.from(run);
			const tails = await walkerTails();
			return rows.map((row) => ({
				id: row.id,
				flow: `${row.projectId}\n${row.flowName ?? ""}`,
				createdAt: instant(row.createdAt),
				endedAt: row.endedAt,
				holdsWalkerTail: tails.has(row.id),
			}));
		},

		async known(runIds) {
			const known = new Set<string>();
			for (const ids of chunksOf(runIds)) {
				const rows = await db
					.select({ id: run.id })
					.from(run)
					.where(inArray(run.id, ids));
				for (const row of rows) known.add(row.id);
			}
			return known;
		},

		async forget(runIds) {
			for (const ids of chunksOf(runIds, FORGET_CHUNK)) {
				await turn();
				await db.batch([
					db.delete(agentSession).where(inArray(agentSession.runId, ids)),
					db.delete(step).where(inArray(step.runId, ids)),
					db.delete(event).where(inArray(event.runId, ids)),
					db.delete(runCommand).where(inArray(runCommand.runId, ids)),
					db
						.delete(notificationDelivery)
						.where(inArray(notificationDelivery.runId, ids)),
					db.delete(runLease).where(inArray(runLease.runId, ids)),
					db.delete(lgWrite).where(inArray(lgWrite.threadId, ids)),
					db.delete(lgCheckpoint).where(inArray(lgCheckpoint.threadId, ids)),
					db.delete(run).where(inArray(run.id, ids)),
				]);
			}
			await turn();
			await forgetUnusedFlowCopies(db);
		},

		async space() {
			const [row] = await db.all<{ size: number; free: number }>(
				sql`select page_count * page_size as size, freelist_count * page_size as free from pragma_page_count(), pragma_freelist_count(), pragma_page_size()`,
			);
			return { size: row?.size ?? 0, free: row?.free ?? 0 };
		},

		async compact() {
			await db.run(sql`VACUUM`);
			await db.run(sql`PRAGMA wal_checkpoint(TRUNCATE)`);
		},
	};
}
