import type { Database } from "@nightshift/db";
import { event } from "@nightshift/db/schema";
import { asDate } from "@nightshift/time";
import { asc, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import {
	type EngineEventType,
	type EventInput,
	groupByRun,
	type LoggedEvent,
} from "../events";
import { getRunRow, type RunRow } from "../run-row";
import { foldRun, nextState, type RunState } from "../state";
import { type RunFiles, runFiles } from "../transcript";
import {
	appendEventRow,
	type EventWrites,
	type LandedEvent,
	landedEvent,
	parseEventRow,
} from "./append";
import { stampedAppend } from "./command-stamp";
import { withImpliedRows } from "./event-rows";

export type ForeignEvent = {
	spaceId: string;
	runId: string;
	stepId: string | null;
	sessionId: string | null;
	type: string;
	payload: string;
	at: number;
	walkerId: string;
	walkerSeq: number;
};

export type LandedListener = (events: readonly LandedEvent[]) => void;

export type Derive<T> = (run: RunState) => T;

export type RunLogOptions = {
	maxIdleEvents?: number;
	walkerId: string | (() => Promise<string>);
	dataDir: string;
	warn?: (line: string, error: unknown) => void;
};

const DEFAULT_MAX_IDLE_EVENTS = 20_000;

type Log = {
	events: LoggedEvent[];
	open: boolean;
};

const isRunEvent = (type: EngineEventType) =>
	type === "RunStarted" || type === "RunResumed" || type === "RunEnded";

function isOpen(events: readonly LoggedEvent[]): boolean {
	const latest = events.findLast((e) => isRunEvent(e.type));
	return latest !== undefined && latest.type !== "RunEnded";
}

function insertBySeq(events: LoggedEvent[], e: LoggedEvent): void {
	let at = events.length;
	while (at > 0 && (events[at - 1] as LoggedEvent).seq > e.seq) at--;
	if (events[at - 1]?.seq === e.seq) return;
	events.splice(at, 0, e);
}

export function createRunLog(db: Database, options: RunLogOptions) {
	const maxIdleEvents = options.maxIdleEvents ?? DEFAULT_MAX_IDLE_EVENTS;
	const logs = new Map<string, Log>();
	const loading = new Map<
		string,
		{ promise: Promise<Log>; landed: LoggedEvent[]; keep: boolean }
	>();
	const memos = new Map<string, Map<Derive<unknown>, unknown>>();
	const states = new Map<string, RunState>();
	const versions = new Map<string, number>();
	const landedListeners = new Set<LandedListener>();
	const warn =
		options.warn ??
		((line: string, error: unknown) => console.error(line, error));
	function landed(events: readonly LandedEvent[]): void {
		if (events.length === 0) return;
		for (const listener of [...landedListeners]) {
			try {
				listener(events);
			} catch (error) {
				warn("[engine] a listener of landed events failed", error);
			}
		}
	}
	const ownWalker = options.walkerId;
	let walker: Promise<string> | undefined =
		typeof ownWalker === "string" ? Promise.resolve(ownWalker) : undefined;
	const walkerId = (): Promise<string> => {
		walker ??=
			typeof ownWalker === "string" ? Promise.resolve(ownWalker) : ownWalker();
		return walker;
	};

	async function readRuns(runIds: readonly string[]) {
		const rows = await db
			.select()
			.from(event)
			.where(
				runIds.length === 1
					? eq(event.runId, runIds[0] as string)
					: inArray(event.runId, [...runIds]),
			)
			.orderBy(asc(event.seq));
		return rows.map(parseEventRow);
	}

	function touch(runId: string, log: Log): void {
		logs.delete(runId);
		logs.set(runId, log);
	}

	function trim(keep: string): void {
		let idle = 0;
		for (const log of logs.values()) if (!log.open) idle += log.events.length;
		for (const [runId, log] of logs) {
			if (idle <= maxIdleEvents) return;
			if (log.open || runId === keep) continue;
			logs.delete(runId);
			idle -= log.events.length;
		}
	}

	function load(runIds: readonly string[]): void {
		const fresh = runIds.filter((id) => !logs.has(id) && !loading.has(id));
		if (fresh.length === 0) return;
		const read = readRuns(fresh).then(groupByRun);
		for (const runId of fresh) {
			const entry = {
				landed: [] as LoggedEvent[],
				keep: false,
				promise: undefined as unknown as Promise<Log>,
			};
			entry.promise = read.then(
				(byRun) => {
					loading.delete(runId);
					const events = byRun.get(runId) ?? [];
					for (const e of entry.landed) insertBySeq(events, e);
					const log = { events, open: isOpen(events) };
					if (entry.keep) {
						logs.set(runId, log);
						trim(runId);
					}
					return log;
				},
				(error: unknown) => {
					loading.delete(runId);
					throw error;
				},
			);
			entry.promise.catch(() => {});
			loading.set(runId, entry);
		}
	}

	function logOf(runId: string): Promise<Log> {
		const cached = logs.get(runId);
		if (cached) {
			touch(runId, cached);
			return Promise.resolve(cached);
		}
		load([runId]);
		const entry = loading.get(runId) as NonNullable<
			ReturnType<typeof loading.get>
		>;
		entry.keep = true;
		return entry.promise;
	}

	function remember<T>(runId: string, fn: Derive<T>, value: T): T {
		let memo = memos.get(runId);
		if (!memo) {
			memo = new Map();
			memos.set(runId, memo);
		}
		memo.set(fn as Derive<unknown>, value);
		return value;
	}

	function stateOf(runId: string, log: Log): RunState {
		let state = states.get(runId);
		if (!state) {
			state = foldRun(log.events);
			states.set(runId, state);
		}
		return state;
	}

	function keep(logged: LoggedEvent): void {
		const runId = logged.runId;
		if (!runId) return;
		versions.set(runId, (versions.get(runId) ?? 0) + 1);
		memos.delete(runId);
		const log = logs.get(runId);
		const state = states.get(runId);
		const next = log && state ? nextState(state, logged) : null;
		if (next) states.set(runId, next);
		else states.delete(runId);
		if (log) {
			insertBySeq(log.events, logged);
			if (isRunEvent(logged.type)) {
				log.open = isOpen(log.events);
				if (!log.open) trim(runId);
			}
		} else {
			loading.get(runId)?.landed.push(logged);
		}
	}

	return {
		async events(runId: string): Promise<LoggedEvent[]> {
			return [...(await logOf(runId)).events];
		},

		async derive<T>(
			runIds: readonly string[],
			fn: Derive<T>,
		): Promise<Map<string, T>> {
			const values = new Map<string, T>();
			const missing: string[] = [];
			for (const runId of runIds) {
				const memo = memos.get(runId);
				if (memo?.has(fn as Derive<unknown>)) {
					values.set(runId, memo.get(fn as Derive<unknown>) as T);
					continue;
				}
				const log = logs.get(runId);
				if (log)
					values.set(runId, remember(runId, fn, fn(stateOf(runId, log))));
				else missing.push(runId);
			}
			if (missing.length === 0) return values;
			load(missing);
			const reads = missing.map((runId) => ({
				runId,
				before: versions.get(runId) ?? 0,
				read: loading.get(runId)?.promise ?? logOf(runId),
			}));
			for (const { runId, before, read } of reads) {
				const loaded = await read;
				const memo = memos.get(runId);
				if (memo?.has(fn as Derive<unknown>)) {
					values.set(runId, memo.get(fn as Derive<unknown>) as T);
					continue;
				}
				const log =
					logs.get(runId) ??
					((versions.get(runId) ?? 0) === before ? loaded : await logOf(runId));
				values.set(runId, remember(runId, fn, fn(stateOf(runId, log))));
			}
			return values;
		},

		async state(runId: string): Promise<RunState> {
			const log = await logOf(runId);
			return stateOf(runId, logs.get(runId) ?? log);
		},

		walkerId,

		row(runId: string): Promise<RunRow> {
			return getRunRow(db, runId);
		},

		async walkedHere(row: Pick<RunRow, "walkerId">): Promise<boolean> {
			return row.walkerId === (await walkerId());
		},

		files(runId: string): RunFiles {
			return runFiles(options.dataDir, runId);
		},

		async append<T extends EngineEventType>(
			input: EventInput<T>,
			writes?: EventWrites,
		): Promise<LoggedEvent> {
			const walker = await walkerId();
			const row = await stampedAppend(input.runId, input.payload, (payload) =>
				appendEventRow(
					db,
					{ ...input, payload },
					walker,
					withImpliedRows(db, input, writes),
				),
			);
			const logged = parseEventRow(row);
			keep(logged);
			landed([landedEvent(row, logged)]);
			return logged;
		},

		async ingest(
			events: readonly ForeignEvent[],
			writes: EventWrites = {},
		): Promise<LoggedEvent[]> {
			const inserts = events.map((e) =>
				db
					.insert(event)
					.values({
						spaceId: e.spaceId,
						runId: e.runId,
						stepId: e.stepId,
						sessionId: e.sessionId,
						type: e.type,
						payload: e.payload,
						at: asDate(e.at),
						walkerId: e.walkerId,
						walkerSeq: e.walkerSeq,
					})
					.onConflictDoNothing()
					.returning(),
			);
			const before = writes.before ?? [];
			const statements = [...before, ...inserts, ...(writes.after ?? [])];
			if (statements.length === 0) return [];
			const results = await db.batch(
				statements as unknown as [
					BatchItem<"sqlite">,
					...BatchItem<"sqlite">[],
				],
			);
			const added: LoggedEvent[] = [];
			const told: LandedEvent[] = [];
			for (const [i] of inserts.entries()) {
				const [row] = results[
					before.length + i
				] as (typeof event.$inferSelect)[];
				if (!row) continue;
				const logged = parseEventRow(row);
				keep(logged);
				added.push(logged);
				told.push(landedEvent(row, logged));
			}
			landed(told);
			return added;
		},

		forget(runIds: readonly string[]): void {
			for (const runId of runIds) {
				logs.delete(runId);
				memos.delete(runId);
				states.delete(runId);
				loading.delete(runId);
				versions.set(runId, (versions.get(runId) ?? 0) + 1);
			}
		},

		onLanded(listener: LandedListener): () => void {
			landedListeners.add(listener);
			return () => landedListeners.delete(listener);
		},

		cached(): Map<string, readonly LoggedEvent[]> {
			return new Map([...logs].map(([runId, log]) => [runId, [...log.events]]));
		},
	};
}

export type RunLog = ReturnType<typeof createRunLog>;
