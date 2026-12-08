import { RoleRefusal } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import { event, hostSpace, syncCursor } from "@nightshift/db/schema";
import {
	type CopyStamp,
	type Engine,
	type LoggedEvent,
	type PeerContext,
	parseTranscript,
	RunNotFound,
	type SpaceArchive,
	type WalkFile,
} from "@nightshift/engine";
import { Refusal, wordsFor } from "@nightshift/refusal";
import { and, eq, gt, inArray, isNull, or, sql } from "drizzle-orm";
import type { ArchiveRef, RunCommand, RunRows, SyncCursors } from "../contract";
import type { HostSpaces } from "../links";
import { createRunCommands, type RunCommands } from "./commands";
import {
	createTranscriptFeeds,
	type FeedPorts,
	type TranscriptFeeds,
} from "./feeds";
import { createPendingOnHosts, type PendingOnHosts } from "./pending-on-hosts";
import type { SentRows } from "./rows";
import { createTakeOvers } from "./take-overs";

const ON_ITS_WAY = "The run is still on its way to this device.";
const MOVED_ON = "The run moved to another device before this reached it.";
const ENDED_ELSEWHERE = "The run ended before this reached it.";
const NOT_HERE = "This device does not run this run.";
const MAY_NOT = "The person who asked may not do this in this Space.";

export type RunHistoryExchange = {
	rowsAfter(input: {
		spaces: readonly string[];
		cursors: SyncCursors;
		only?: string;
		except?: string;
		limit?: number;
		sent?: SentRows;
	}): Promise<{ rows: RunRows; cursors: SyncCursors }>;
	ingest(
		rows: RunRows,
		check?: { walker?: string; spaces?: readonly string[] },
	): Promise<LoggedEvent[]>;
	onSpend(
		listener: () => void,
		scope: { spaces: readonly string[]; only?: string; except?: string },
	): () => void;
	cursorsWith(hostId: string): Promise<SyncCursors>;
	advance(hostId: string, cursors: SyncCursors): Promise<void>;
	pushed(
		hostId: string,
		spaces: readonly string[],
		walker: string,
	): Promise<boolean>;
	unsent(runIds: readonly string[]): Promise<Set<string>>;
	landed(
		signal: AbortSignal,
		timeoutMs: number,
		scope?: Parameters<PeerContext["history"]["onLanded"]>[1],
	): Promise<void>;
	apply(
		command: RunCommand,
		engine: Pick<Engine, "runs">,
	): Promise<string | null>;
	walkFilesOf(batch: RunRows): Promise<WalkFile[]>;
	runOwner(
		runId: string,
	): Promise<{ walkerId: string; spaceId: string } | null>;
	stepOwner(
		stepId: string,
	): Promise<{ runId: string; walkerId: string; spaceId: string } | null>;
	commands: RunCommands;
	pendingOnHosts: PendingOnHosts;
	feeds: TranscriptFeeds;
	archive: {
		read(ref: ArchiveRef): Promise<string | null>;
		write(ref: ArchiveRef, content: string, stamp?: CopyStamp): Promise<void>;
		own: PeerContext["runs"]["ownFile"];
	};
	close(): void;
};

export function createRunHistoryExchange(deps: {
	db: Database;
	archive: Pick<SpaceArchive, "here" | "read">;
	context: Pick<
		PeerContext,
		"device" | "walkerId" | "history" | "runs" | "ready"
	>;
	hostSpaces: HostSpaces;
	upstream?: FeedPorts["upstream"];
}): RunHistoryExchange {
	const { db, archive, context, hostSpaces } = deps;
	const { history, runs } = context;
	const { runOwner } = history;

	const here = async () => [await context.walkerId(), context.device.id];

	const takeOvers = createTakeOvers({
		ready: context.ready,
		arriving: async () => history.arriving(await here()),
		takeOver: (runId) => runs.takeOver(runId),
	});

	const feeds = createTranscriptFeeds({
		watch: history.watch,
		selfId: () => context.walkerId(),
		runOwner,
		hostOf: (spaceId) => hostSpaces.hostOf(spaceId),
		stepEnded: async (step) => (await runs.stepStamp(step))?.ended === true,
		ownEntries: (at) => history.ownTranscript(at),
		async archived(at) {
			const known = await runs.stepStamp(at);
			const text = await archive
				.read({ kind: "transcript", ...at }, known)
				.catch(() => null);
			return text === null ? null : parseTranscript(text);
		},
		...(deps.upstream ? { upstream: deps.upstream } : {}),
	});

	async function dropReopenedCopies(added: readonly LoggedEvent[]) {
		for (const e of added) {
			if (e.type !== "StepReopened" || !e.runId || !e.stepId) continue;
			const owner = await runOwner(e.runId);
			if (!owner || (await hostSpaces.hostOf(owner.spaceId)) === null) {
				continue;
			}
			await archive.here.drop({
				kind: "transcript",
				spaceId: owner.spaceId,
				runId: e.runId,
				stepId: e.stepId,
			});
		}
	}

	async function standing(
		runId: string,
		spaceId: string,
	): Promise<"here" | "on-its-way" | string> {
		const owner = await runOwner(runId);
		if (owner === null) return "on-its-way";
		if (owner.spaceId !== spaceId) return NOT_HERE;
		const ids = await here();
		if (ids.includes(owner.walkerId)) return "here";
		const events = await history.events(runId);
		const lastMove = events.findLast((e) => e.type === "WalkerMoved");
		if (
			lastMove?.type === "WalkerMoved" &&
			ids.includes(lastMove.payload.from)
		) {
			return MOVED_ON;
		}
		const last = events.at(-1);
		if (last?.type === "RunEnded" && last.payload.status === "finished") {
			return ENDED_ELSEWHERE;
		}
		return "on-its-way";
	}

	async function cursorsWith(hostId: string): Promise<SyncCursors> {
		const rows = await db
			.select()
			.from(syncCursor)
			.where(eq(syncCursor.hostId, hostId));
		const cursors: SyncCursors = {};
		for (const row of rows) {
			cursors[row.spaceId] = {
				...cursors[row.spaceId],
				[row.walkerId]: row.walkerSeq,
			};
		}
		return cursors;
	}

	function landedWithin(
		timeoutMs: number,
		signal?: AbortSignal,
		scope?: Parameters<typeof history.onLanded>[1],
	) {
		return new Promise<void>((resolve) => {
			if (signal?.aborted) return resolve();
			const done = () => {
				clearTimeout(timer);
				off();
				signal?.removeEventListener("abort", done);
				resolve();
			};
			const timer = setTimeout(done, timeoutMs);
			const off = history.onLanded(done, scope);
			signal?.addEventListener("abort", done, { once: true });
		});
	}

	return {
		async rowsAfter({ sent, ...input }) {
			const { rows, cursors } = await history.rowsAfter({
				...input,
				...(sent ? { sent: sent.ids } : {}),
			});
			const spends = history.spendsAfter({
				spaces: input.spaces,
				...(input.only !== undefined ? { only: input.only } : {}),
				...(input.except !== undefined ? { except: input.except } : {}),
				sent: sent?.spends ?? new Map(),
			});
			return { rows: { ...rows, spends }, cursors };
		},

		async ingest({ spends, ...rows }, check = {}) {
			const added =
				rows.events.length > 0 ? await history.ingest(rows, check) : [];
			await dropReopenedCopies(added);
			if (added.some((e) => e.type === "WalkerMoved")) takeOvers.look();
			await history.spent(spends, check);
			return added;
		},

		onSpend: (listener, scope) => history.onSpend(listener, scope),

		cursorsWith,

		async advance(hostId, cursors) {
			for (const [spaceId, walkers] of Object.entries(cursors)) {
				for (const [walkerId, walkerSeq] of Object.entries(walkers)) {
					await db
						.insert(syncCursor)
						.values({ hostId, spaceId, walkerId, walkerSeq })
						.onConflictDoUpdate({
							target: [
								syncCursor.hostId,
								syncCursor.spaceId,
								syncCursor.walkerId,
							],
							set: {
								walkerSeq: sql`max(${syncCursor.walkerSeq}, excluded.walker_seq)`,
								updatedAt: sql`(cast(unixepoch('subsecond') * 1000 as integer))`,
							},
						});
				}
			}
		},

		async pushed(hostId, spaces, walker) {
			if (spaces.length === 0) return true;
			const { rows } = await history.rowsAfter({
				spaces,
				cursors: await cursorsWith(hostId),
				only: walker,
				limit: 1,
			});
			return rows.events.length === 0;
		},

		async unsent(runIds) {
			const unsent = new Set<string>();
			const walkers = await here();
			for (let i = 0; i < runIds.length; i += 500) {
				const rows = await db
					.selectDistinct({ runId: event.runId })
					.from(event)
					.innerJoin(
						hostSpace,
						and(eq(hostSpace.spaceId, event.spaceId), isNull(hostSpace.leftAt)),
					)
					.leftJoin(
						syncCursor,
						and(
							eq(syncCursor.hostId, hostSpace.hostId),
							eq(syncCursor.spaceId, event.spaceId),
							eq(syncCursor.walkerId, event.walkerId),
						),
					)
					.where(
						and(
							inArray(event.runId, runIds.slice(i, i + 500)),
							inArray(event.walkerId, walkers),
							or(
								isNull(syncCursor.walkerSeq),
								gt(event.walkerSeq, syncCursor.walkerSeq),
							),
						),
					);
				for (const row of rows) if (row.runId) unsent.add(row.runId);
			}
			return unsent;
		},

		landed: (signal, timeoutMs, scope) =>
			landedWithin(timeoutMs, signal, scope),

		async apply(command, engine) {
			if (await history.applied(command)) return null;
			const stands = await standing(command.runId, command.spaceId);
			if (stands === "on-its-way") throw new Refusal("conflict", ON_ITS_WAY);
			if (stands !== "here") return stands;
			if (!(await takeOvers.arrived(command.runId))) {
				throw new Refusal("conflict", ON_ITS_WAY);
			}
			try {
				await history.applying(command, () =>
					engine.runs.act(
						{ personId: command.personId, door: "command" },
						{ spaceId: command.spaceId, runId: command.runId, action: command },
					),
				);
				return null;
			} catch (error) {
				if (error instanceof RunNotFound || error instanceof RoleRefusal) {
					return MAY_NOT;
				}
				if (!(error instanceof Refusal)) {
					console.error(
						`[devices] command ${command.kind} on run ${command.runId} failed:`,
						error,
					);
				}
				return wordsFor(error);
			}
		},

		async walkFilesOf(batch) {
			const ended = new Map<string, string[]>();
			for (const e of batch.events) {
				const stepId = e.type === "StepEnded" ? e.stepId : null;
				if (!stepId && e.type !== "RunEnded") continue;
				const steps = ended.get(e.runId) ?? [];
				if (stepId) steps.push(stepId);
				ended.set(e.runId, steps);
			}
			const files: WalkFile[] = [];
			for (const [runId, steps] of ended) {
				files.push(...(await runs.exportWalk(runId, { steps })));
			}
			return files;
		},

		runOwner,
		stepOwner: history.stepOwner,
		commands: createRunCommands({ db }),
		pendingOnHosts: createPendingOnHosts(),
		feeds,
		archive: {
			async read(ref) {
				const known =
					ref.kind === "checkpoint" ? null : await runs.stepStamp(ref);
				return archive.here.read(ref, known);
			},
			async write(ref, content, stamp) {
				await archive.here.write({ ref, content, ...(stamp ? { stamp } : {}) });
				if (ref.kind === "transcript")
					history.stepChanged(ref.runId, ref.stepId);
			},
			own: runs.ownFile,
		},
		close: () => takeOvers.close(),
	};
}
