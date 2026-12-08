import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import type { Database } from "@nightshift/db";
import {
	agentSession,
	event,
	flowCopy,
	run,
	step,
} from "@nightshift/db/schema";
import { instant } from "@nightshift/time";
import { and, asc, eq, gt, inArray, isNotNull, sql } from "drizzle-orm";
import { asCommand, lastWalkerSeqOf, type RunLog } from "../run-log";
import { runsArriving } from "../run-row";
import type { LiveSpend } from "../state";
import {
	type BusItem,
	commandLogPath,
	type RunBus,
	readTranscriptFile,
	type TranscriptEntry,
	transcriptToRead,
} from "../transcript";
import { createHistoryIngest } from "./history-ingest";
import {
	ForeignRowsError,
	type HistoryCursors,
	type HistoryRows,
	NO_ROWS,
	type OwnStepFiles,
} from "./history-rows";
import { createLandedFeed, type LandedFeed } from "./landed";

export type RunHistory = ReturnType<typeof createRunHistory>;

export async function runPlaceOf(
	db: Database,
	runId: string,
): Promise<{ walkerId: string; spaceId: string; projectId: string } | null> {
	const [row] = await db
		.select({
			spaceId: run.spaceId,
			projectId: run.projectId,
			walkerId: run.walkerId,
		})
		.from(run)
		.where(eq(run.id, runId));
	return row ?? null;
}

export function createRunHistory(deps: {
	db: Database;
	dataDir: string;
	log: RunLog;
	bus: RunBus;
	landed?: LandedFeed;
}) {
	const { db, dataDir, log, bus } = deps;
	const landed: LandedFeed = deps.landed ?? createLandedFeed({ db, log });

	async function rowsAfter(input: {
		spaces: readonly string[];
		cursors: HistoryCursors;
		only?: string;
		except?: string;
		limit?: number;
		sent?: ReadonlySet<string>;
	}): Promise<{ rows: HistoryRows; cursors: HistoryCursors }> {
		const limit = input.limit ?? 500;
		const found: (typeof event.$inferSelect)[] = [];
		const cursors: HistoryCursors = {};
		const scope = {
			...(input.only !== undefined ? { only: input.only } : {}),
			...(input.except !== undefined ? { except: input.except } : {}),
		};
		if (!landed.hasAfter(input.spaces, input.cursors, scope)) {
			return { rows: NO_ROWS, cursors };
		}
		const walkers = await landed.walkersAfter(
			input.spaces,
			input.cursors,
			scope,
		);
		const next = new Map<(typeof found)[number], number>();
		for (const { spaceId, walkerId, after } of walkers) {
			const list = await db
				.select()
				.from(event)
				.where(
					and(
						eq(event.walkerId, walkerId),
						gt(event.walkerSeq, after),
						eq(event.spaceId, spaceId),
						isNotNull(event.runId),
					),
				)
				.orderBy(asc(event.walkerSeq))
				.limit(limit);
			for (const [i, e] of list.entries()) next.set(e, i);
			found.push(...list);
		}
		const taken = new Map<string, number>();
		const events: typeof found = [];
		for (const e of found.sort((x, y) => x.seq - y.seq)) {
			if (events.length >= limit) break;
			const key = `${e.spaceId}\n${e.walkerId}`;
			if (next.get(e) !== (taken.get(key) ?? 0)) continue;
			taken.set(key, (taken.get(key) ?? 0) + 1);
			events.push(e);
			cursors[e.spaceId] = { ...cursors[e.spaceId], [e.walkerId]: e.walkerSeq };
		}
		return { rows: await withParents(events, input.sent), cursors };
	}

	async function withParents(
		events: (typeof event.$inferSelect)[],
		sent: ReadonlySet<string> = new Set(),
	): Promise<HistoryRows> {
		if (events.length === 0) return NO_ROWS;
		const ids = (pick: (e: (typeof events)[number]) => string | null) => [
			...new Set(
				events
					.map(pick)
					.filter((id): id is string => id !== null && !sent.has(id)),
			),
		];
		const runIds = ids((e) => e.runId);
		const stepIds = ids((e) => e.stepId);
		const sessionIds = ids((e) => e.sessionId);
		const [runs, steps, sessions] = await Promise.all([
			runIds.length ? db.select().from(run).where(inArray(run.id, runIds)) : [],
			stepIds.length
				? db.select().from(step).where(inArray(step.id, stepIds))
				: [],
			sessionIds.length
				? db
						.select()
						.from(agentSession)
						.where(inArray(agentSession.id, sessionIds))
				: [],
		]);
		const hashes = [
			...new Set(runs.flatMap((r) => [r.flowHash, r.bodyFlowsHash])),
		].filter((hash) => !sent.has(hash));
		const flows = hashes.length
			? await db.select().from(flowCopy).where(inArray(flowCopy.hash, hashes))
			: [];
		return {
			runs: runs.map((r) => ({ ...r, createdAt: instant(r.createdAt) })),
			flows,
			steps: steps.map((s) => ({ ...s, createdAt: instant(s.createdAt) })),
			sessions: sessions.map((s) => ({
				...s,
				createdAt: instant(s.createdAt),
			})),
			events: events.map((e) => ({
				spaceId: e.spaceId,
				runId: e.runId as string,
				stepId: e.stepId,
				sessionId: e.sessionId,
				type: e.type,
				payload: e.payload,
				at: instant(e.at),
				walkerId: e.walkerId,
				walkerSeq: e.walkerSeq,
			})),
		};
	}

	const ingest = createHistoryIngest({ db, log, bus });

	async function runOwner(
		runId: string,
	): Promise<{ walkerId: string; spaceId: string } | null> {
		const [row] = await db
			.select({ walkerId: run.walkerId, spaceId: run.spaceId })
			.from(run)
			.where(eq(run.id, runId));
		return row ?? null;
	}

	const runPlace = (runId: string) => runPlaceOf(db, runId);

	async function lastWalkerSeq(walkerId: string): Promise<number> {
		const [row] = await db.all<{ last: number }>(
			sql`select ${lastWalkerSeqOf(walkerId)} as last`,
		);
		return row?.last ?? 0;
	}

	async function stepOwner(
		stepId: string,
	): Promise<{ runId: string; walkerId: string; spaceId: string } | null> {
		const [row] = await db
			.select({
				runId: step.runId,
				walkerId: run.walkerId,
				spaceId: step.spaceId,
			})
			.from(step)
			.innerJoin(run, eq(run.id, step.runId))
			.where(eq(step.id, stepId));
		return row ?? null;
	}

	async function ownStepFiles(
		stepId: string,
		walkerId: string,
	): Promise<OwnStepFiles | null> {
		const [row] = await db
			.select({
				spaceId: step.spaceId,
				runId: step.runId,
				transcriptPath: step.transcriptPath,
				walkerId: run.walkerId,
			})
			.from(step)
			.innerJoin(run, eq(run.id, step.runId))
			.where(eq(step.id, stepId));
		if (!row || row.walkerId !== walkerId) return null;
		const read = async (path: string) =>
			existsSync(path) ? readFile(path, "utf8") : null;
		return {
			spaceId: row.spaceId,
			runId: row.runId,
			transcript: await read(
				transcriptToRead(dataDir, row.runId, stepId, row.transcriptPath),
			),
			log: await read(commandLogPath(dataDir, row.runId, stepId)),
		};
	}

	async function ownTranscript(at: {
		runId: string;
		stepId: string;
	}): Promise<TranscriptEntry[]> {
		const [row] = await db
			.select({ runId: step.runId, transcriptPath: step.transcriptPath })
			.from(step)
			.where(eq(step.id, at.stepId));
		if (!row || row.runId !== at.runId) return [];
		return readTranscriptFile(
			transcriptToRead(dataDir, at.runId, at.stepId, row.transcriptPath),
		);
	}

	async function applied(command: {
		id: string;
		runId: string;
	}): Promise<boolean> {
		const [row] = await db
			.select({ seq: event.seq })
			.from(event)
			.where(
				and(
					eq(event.runId, command.runId),
					sql`json_extract(${event.payload}, '$.commandId') = ${command.id}`,
				),
			)
			.limit(1);
		return row !== undefined;
	}

	function arriving(here: readonly string[]): Promise<string[]> {
		return runsArriving(db, here);
	}

	async function devicePresence(): Promise<Map<string, string>> {
		const presence = await db
			.select({
				deviceId: sql<string>`json_extract(${event.payload}, '$.deviceId')`,
				type: event.type,
			})
			.from(event)
			.where(inArray(event.type, ["DeviceOnline", "DeviceOffline"]))
			.orderBy(asc(event.seq));
		return new Map(presence.map((p) => [p.deviceId, p.type]));
	}

	type SpendScope = {
		spaces: readonly string[];
		only?: string;
		except?: string;
	};

	const inScope = (spend: LiveSpend, scope: SpendScope) =>
		scope.spaces.includes(spend.spaceId) &&
		(scope.only === undefined || spend.walkerId === scope.only) &&
		(scope.except === undefined || spend.walkerId !== scope.except);

	function spendsAfter(
		scope: SpendScope & { sent: ReadonlyMap<string, number> },
	): LiveSpend[] {
		return log
			.spends()
			.filter(
				(spend) =>
					inScope(spend, scope) &&
					spend.at > (scope.sent.get(spend.sessionId) ?? -1),
			);
	}

	async function spent(
		spends: readonly LiveSpend[],
		check: { walker?: string; spaces?: readonly string[] } = {},
	): Promise<void> {
		const known: LiveSpend[] = [];
		for (const spend of spends) {
			const owner = await runOwner(spend.runId);
			if (owner === null) continue;
			known.push(spend);
			const foreign =
				owner.spaceId !== spend.spaceId ||
				owner.walkerId !== spend.walkerId ||
				(check.walker !== undefined && spend.walkerId !== check.walker) ||
				(check.spaces !== undefined && !check.spaces.includes(spend.spaceId));
			if (foreign) {
				throw new ForeignRowsError(
					"A device may only send the spend of the runs it walks, in Spaces its owner is in.",
				);
			}
		}
		for (const spend of known) {
			if (await log.spend(spend)) {
				bus.publish(spend.runId, {
					kind: "step-changed",
					stepId: spend.stepId,
				});
			}
		}
	}

	function onSpend(listener: () => void, scope: SpendScope): () => void {
		return log.onSpend((spend) => {
			if (inScope(spend, scope)) listener();
		});
	}

	return {
		rowsAfter,
		spendsAfter,
		spent,
		onSpend,
		ingest,
		runOwner,
		runPlace,
		lastWalkerSeq,
		stepOwner,
		ownStepFiles,
		ownTranscript,
		devicePresence,
		applied,
		applying: asCommand,
		arriving,
		events: (runId: string) => log.events(runId),
		watch: (runId: string, listener: (item: BusItem) => void) =>
			bus.subscribe(runId, listener),
		stepChanged(runId: string, stepId: string): void {
			bus.publish(runId, { kind: "step-changed", stepId });
		},
	};
}
