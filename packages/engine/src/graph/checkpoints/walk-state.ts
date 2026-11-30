import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { Database } from "@nightshift/db";
import { lgCheckpoint, lgWrite, step } from "@nightshift/db/schema";
import { and, eq, sql } from "drizzle-orm";
import type { WalkFile, WalkRef } from "../../archive";
import {
	copyStamps,
	ForeignRowsError,
	parseTranscript,
	type RunHistory,
	type RunLog,
	readTranscriptFile,
	stepIdsOfRun,
} from "../../log";

export type WalkFiles = {
	exportWalk(
		runId: string,
		options?: { steps?: readonly string[] },
	): Promise<WalkFile[]>;
	ownFile(ref: WalkRef): Promise<string | null>;
};

export type RunWalks = WalkFiles & {
	importWalk(runId: string, checkpoint: string): Promise<void>;
	importTranscript(
		runId: string,
		stepId: string,
		content: string,
	): Promise<void>;
};

export function createRunWalks(deps: {
	db: Database;
	log: Pick<RunLog, "walkerId" | "derive" | "files">;
	history: Pick<RunHistory, "runOwner" | "ownStepFiles">;
}): RunWalks {
	const { db, log, history } = deps;

	async function ownSpace(runId: string): Promise<string | null> {
		const owner = await history.runOwner(runId);
		if (!owner || owner.walkerId !== (await log.walkerId())) return null;
		return owner.spaceId;
	}

	async function exportWalk(
		runId: string,
		options: { steps?: readonly string[] } = {},
	): Promise<WalkFile[]> {
		const spaceId = await ownSpace(runId);
		if (spaceId === null) return [];
		const self = await log.walkerId();
		const { steps } = options;
		const stamps = (await log.derive([runId], copyStamps)).get(runId);
		const files: WalkFile[] = [];
		for (const stepId of await stepIdsOfRun(db, runId)) {
			if (steps && !steps.includes(stepId)) continue;
			const stamp = stamps?.get(stepId);
			const own = await history.ownStepFiles(stepId, self);
			if (!own) continue;
			const at = { spaceId, runId, stepId };
			const stamped = stamp ? { stamp } : {};
			if (own.transcript !== null) {
				files.push({
					ref: { kind: "transcript", ...at },
					content: own.transcript,
					...stamped,
				});
			}
			if (own.log !== null) {
				files.push({
					ref: { kind: "log", ...at },
					content: own.log,
					...stamped,
				});
			}
		}
		files.push({
			ref: { kind: "checkpoint", spaceId, runId },
			content: await checkpointSnapshot(db, runId),
		});
		return files;
	}

	async function ownFile(ref: WalkRef): Promise<string | null> {
		if ((await ownSpace(ref.runId)) === null) return null;
		if (ref.kind === "checkpoint") return checkpointSnapshot(db, ref.runId);
		const own = await history.ownStepFiles(ref.stepId, await log.walkerId());
		if (!own || own.runId !== ref.runId) return null;
		return ref.kind === "log" ? own.log : own.transcript;
	}

	async function importWalk(runId: string, checkpoint: string): Promise<void> {
		const {
			runId: of,
			checkpoints,
			writes,
		} = JSON.parse(checkpoint) as CheckpointFile;
		const rows = [...checkpoints, ...writes];
		if (of !== runId || rows.some((r) => r.threadId !== runId)) {
			throw new ForeignRowsError(
				"The checkpoint is not of this run. Nothing was written.",
			);
		}
		const buffer = (value: string | null) =>
			value === null ? null : Buffer.from(value, "base64");
		const inserts = [
			...checkpoints.map((c) =>
				db
					.insert(lgCheckpoint)
					.values({
						...c,
						checkpoint: buffer(c.checkpoint),
						metadata: buffer(c.metadata),
					})
					.onConflictDoNothing(),
			),
			...writes.map((w) =>
				db
					.insert(lgWrite)
					.values({ ...w, value: buffer(w.value) })
					.onConflictDoNothing(),
			),
		];
		const [first, ...rest] = inserts;
		if (first) await db.batch([first, ...rest]);
	}

	async function importTranscript(
		runId: string,
		stepId: string,
		content: string,
	): Promise<void> {
		const [row] = await db
			.select({ runId: step.runId })
			.from(step)
			.where(eq(step.id, stepId));
		if (!row || row.runId !== runId) return;
		const path = log.files(runId).transcript(stepId);
		const lastOf = (entries: readonly { seq: number }[]) =>
			entries.at(-1)?.seq ?? 0;
		if (
			lastOf(await readTranscriptFile(path)) >= lastOf(parseTranscript(content))
		) {
			return;
		}
		await mkdir(dirname(path), { recursive: true });
		await writeFile(path, content);
	}

	return { exportWalk, ownFile, importWalk, importTranscript };
}

async function checkpointSnapshot(
	db: Database,
	runId: string,
): Promise<string> {
	const latest = sql`(select max(c.checkpoint_id) from ${lgCheckpoint} c where c.thread_id = ${lgCheckpoint.threadId} and c.checkpoint_ns = ${lgCheckpoint.checkpointNs})`;
	const checkpoints = await db
		.select()
		.from(lgCheckpoint)
		.where(
			and(
				eq(lgCheckpoint.threadId, runId),
				sql`${lgCheckpoint.checkpointId} = ${latest}`,
			),
		);
	const writes = [];
	for (const c of checkpoints) {
		writes.push(
			...(await db
				.select()
				.from(lgWrite)
				.where(
					and(
						eq(lgWrite.threadId, runId),
						eq(lgWrite.checkpointNs, c.checkpointNs),
						eq(lgWrite.checkpointId, c.checkpointId),
					),
				)),
		);
	}
	const base64 = (value: Buffer | null) => value?.toString("base64") ?? null;
	return JSON.stringify({
		runId,
		checkpoints: checkpoints.map((c) => ({
			...c,
			checkpoint: base64(c.checkpoint),
			metadata: base64(c.metadata),
		})),
		writes: writes.map((w) => ({ ...w, value: base64(w.value) })),
	});
}

type CheckpointFile = {
	runId: string;
	checkpoints: (Omit<
		typeof lgCheckpoint.$inferInsert,
		"checkpoint" | "metadata"
	> & {
		checkpoint: string | null;
		metadata: string | null;
	})[];
	writes: (Omit<typeof lgWrite.$inferInsert, "value"> & {
		value: string | null;
	})[];
};
