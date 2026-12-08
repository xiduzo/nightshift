import { type Database, runBatch } from "@nightshift/db";
import { event } from "@nightshift/db/schema";
import { asDate, now } from "@nightshift/time";
import { asc, eq, inArray } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import {
	type EngineEventType,
	type EventInput,
	groupByRun,
	type LoggedEvent,
} from "../events";
import { getRunRow, type RunRow } from "../run-row";
import {
	foldRun,
	type LiveSpend,
	nextState,
	type RunState,
	withLiveSpend,
} from "../state";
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
import { oneAtATime } from "./exclusive";
import {
	chunksOf,
	eventKey,
	type FactsValues,
	factsOf,
	factsRow,
	knownEvents,
	type ListFacts,
	type RunFlows,
	readFlows,
	runsWithoutFacts,
} from "./list-facts";
import { peerSpends } from "./peer-spends";
import { spendCheckpoints } from "./spend-checkpoints";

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
	facts: ListFacts;
	warn?: (line: string, error: unknown) => void;
};

type ArrivingRuns = ReadonlyMap<string, RunFlows>;

const DEFAULT_MAX_IDLE_EVENTS = 20_000;

const FILL_CHUNK = 50;

const turn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

type Log = {
	events: LoggedEvent[];
	open: boolean;
	state?: RunState;
	view?: RunState;
	memos?: Map<Derive<unknown>, unknown>;
	flows?: Promise<RunFlows>;
};

type EventRow = typeof event.$inferSelect;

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

function stateOf(log: Log): RunState {
	log.state ??= foldRun(log.events);
	return log.state;
}

function viewOf(
	log: Log,
	spends: ReadonlyMap<string, LiveSpend> | undefined,
): RunState {
	if (!spends?.size) return stateOf(log);
	log.view ??= withLiveSpend(stateOf(log), spends.values());
	return log.view;
}

function derived<T>(
	log: Log,
	fn: Derive<T>,
	spends: ReadonlyMap<string, LiveSpend> | undefined,
): T {
	log.memos ??= new Map();
	if (log.memos.has(fn as Derive<unknown>)) {
		return log.memos.get(fn as Derive<unknown>) as T;
	}
	const value = fn(viewOf(log, spends));
	log.memos.set(fn as Derive<unknown>, value);
	return value;
}

function unsaved(
	e: Omit<EventRow, "seq" | "at"> & { at: number },
): LoggedEvent {
	return parseEventRow({ ...e, seq: 0, at: asDate(e.at) });
}

export function createRunLog(db: Database, options: RunLogOptions) {
	const maxIdleEvents = options.maxIdleEvents ?? DEFAULT_MAX_IDLE_EVENTS;
	const logs = new Map<string, Log>();
	const loading = new Map<
		string,
		{ promise: Promise<Log>; landed: LoggedEvent[]; keep: boolean }
	>();
	const watching = new Set<Set<string>>();
	const exclusive = oneAtATime();
	const landedListeners = new Set<LandedListener>();
	const live = new Map<string, Map<string, LiveSpend>>();
	const spendListeners = new Set<(spend: LiveSpend) => void>();
	let filling: Promise<number> | undefined;
	const warn =
		options.warn ??
		((line: string, error: unknown) => console.error(line, error));
	const checkpoints = spendCheckpoints(db, warn);
	const seeded = () => checkpoints.seed(live);
	const peers = peerSpends(live, (runId) => respend(runId));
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

	async function readRuns(runIds: readonly string[]): Promise<LoggedEvent[]> {
		if (runIds.length === 1) {
			const rows = await db
				.select()
				.from(event)
				.where(eq(event.runId, runIds[0] as string))
				.orderBy(asc(event.seq));
			return rows.map(parseEventRow);
		}
		const events: LoggedEvent[] = [];
		for (const chunk of chunksOf(runIds)) {
			const rows = await db
				.select()
				.from(event)
				.where(inArray(event.runId, chunk))
				.orderBy(asc(event.seq));
			for (const row of rows) events.push(parseEventRow(row));
		}
		return events;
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

	function respend(runId: string): void {
		const current = logs.get(runId);
		if (current) {
			current.view = undefined;
			current.memos = undefined;
		}
		changed(runId);
	}

	function changed(runId: string): void {
		for (const seen of watching) seen.add(runId);
	}

	function spendEnds(logged: LoggedEvent, runId: string): void {
		if (logged.type === "RunEnded") {
			live.delete(runId);
			checkpoints.ended(runId, null);
		} else if (logged.type === "SessionEnded" && logged.sessionId) {
			live.get(runId)?.delete(logged.sessionId);
			checkpoints.ended(runId, logged.sessionId);
		}
		checkpoints.landed(runId, logged.type);
	}

	function keep(logged: LoggedEvent): void {
		const runId = logged.runId;
		if (!runId) return;
		changed(runId);
		spendEnds(logged, runId);
		const log = logs.get(runId);
		if (!log) {
			loading.get(runId)?.landed.push(logged);
			return;
		}
		log.state = (log.state && nextState(log.state, logged)) ?? undefined;
		log.view = undefined;
		log.memos = undefined;
		insertBySeq(log.events, logged);
		if (isRunEvent(logged.type)) log.open = isOpen(log.events);
		if (!log.open) trim(runId);
	}

	function flowsOf(runId: string, log: Log): Promise<RunFlows> {
		log.flows ??= readFlows(db, runId).catch((error: unknown) => {
			log.flows = undefined;
			throw error;
		});
		return log.flows;
	}

	async function factsAfter(
		runId: string,
		fresh: readonly LoggedEvent[],
		arriving?: RunFlows,
	): Promise<FactsValues> {
		const log = await logOf(runId);
		let state = stateOf(log);
		let seq = Math.max(state.lastSeq, 0);
		for (const e of fresh)
			state = nextState(state, { ...e, seq: ++seq }) ?? state;
		return factsOf(options.facts, state, () =>
			arriving ? Promise.resolve(arriving) : flowsOf(runId, log),
		);
	}

	async function refresh(runId: string): Promise<void> {
		logs.delete(runId);
		changed(runId);
		const values = await factsAfter(runId, []);
		await runBatch(db, [factsRow(db, runId, values)]);
	}

	async function fill(): Promise<number> {
		const stale = await runsWithoutFacts(db, options.facts.version);
		for (const chunk of chunksOf(stale, FILL_CHUNK)) {
			await turn();
			await exclusive(chunk, async () => {
				const byRun = groupByRun(await readRuns(chunk));
				const rows: BatchItem<"sqlite">[] = [];
				for (const runId of chunk) {
					const values = await factsOf(
						options.facts,
						foldRun(byRun.get(runId) ?? []),
						() => readFlows(db, runId),
					);
					rows.push(factsRow(db, runId, values));
				}
				await runBatch(db, rows);
			}).catch((error: unknown) => {
				warn("[engine] could not write the list facts of some runs", error);
			});
		}
		return stale.length;
	}

	return {
		async events(runId: string): Promise<LoggedEvent[]> {
			return [...(await logOf(runId)).events];
		},

		async derive<T>(
			runIds: readonly string[],
			fn: Derive<T>,
		): Promise<Map<string, T>> {
			await seeded();
			const values = new Map<string, T>();
			const missing: string[] = [];
			for (const runId of runIds) {
				const log = logs.get(runId);
				if (log) values.set(runId, derived(log, fn, live.get(runId)));
				else missing.push(runId);
			}
			if (missing.length === 0) return values;
			const seen = new Set<string>();
			watching.add(seen);
			try {
				load(missing);
				const reads = missing.map((runId) => ({
					runId,
					read: loading.get(runId)?.promise ?? logOf(runId),
				}));
				for (const { runId, read } of reads) {
					const loaded = await read;
					const log =
						logs.get(runId) ?? (seen.has(runId) ? await logOf(runId) : loaded);
					values.set(runId, derived(log, fn, live.get(runId)));
				}
			} finally {
				watching.delete(seen);
			}
			return values;
		},

		async state(runId: string): Promise<RunState> {
			await seeded();
			const log = await logOf(runId);
			return viewOf(logs.get(runId) ?? log, live.get(runId));
		},

		async spend(spend: LiveSpend): Promise<boolean> {
			const { runId, sessionId } = spend;
			await seeded();
			const log = await logOf(runId);
			const session = stateOf(log).sessions.get(sessionId);
			const known = live.get(runId)?.get(sessionId);
			if (!log.open || session?.ending || (known && known.at >= spend.at)) {
				return false;
			}
			const spends = live.get(runId) ?? new Map<string, LiveSpend>();
			spends.set(sessionId, spend);
			live.set(runId, spends);
			respend(runId);
			if (spend.walkerId === (await walkerId())) checkpoints.spent(spend);
			else peers.heard(spend);
			for (const listener of [...spendListeners]) {
				try {
					listener(spend);
				} catch (error) {
					warn("[engine] a listener of the spend so far failed", error);
				}
			}
			return true;
		},

		spends(): LiveSpend[] {
			peers.dropStale();
			return [...live.values()].flatMap((spends) => [...spends.values()]);
		},

		onSpend(listener: (spend: LiveSpend) => void): () => void {
			spendListeners.add(listener);
			return () => spendListeners.delete(listener);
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
			const runId = input.runId ?? null;
			const { row, logged } = await stampedAppend(
				runId,
				input.payload,
				async (payload) => {
					const implied = withImpliedRows(db, input, writes);
					const at = now();
					const write = async (after: readonly BatchItem<"sqlite">[]) => {
						const row = await appendEventRow(
							db,
							{ ...input, payload },
							walker,
							at,
							{
								before: implied.before ?? [],
								after: [...(implied.after ?? []), ...after],
							},
						);
						const logged = parseEventRow(row);
						keep(logged);
						return { row, logged };
					};
					if (runId === null) return write([]);
					return exclusive([runId], async () => {
						const facts = await factsAfter(runId, [
							unsaved({
								spaceId: "",
								runId,
								stepId: input.stepId ?? null,
								sessionId: input.sessionId ?? null,
								type: input.type,
								payload: JSON.stringify(payload),
								at,
								walkerId: walker,
								walkerSeq: 0,
							}),
						]);
						return write([factsRow(db, runId, facts)]);
					});
				},
			);
			landed([landedEvent(row, logged)]);
			return logged;
		},

		async ingest(
			events: readonly ForeignEvent[],
			writes: EventWrites & { runs?: ArrivingRuns } = {},
		): Promise<LoggedEvent[]> {
			const runIds = [...new Set(events.map((e) => e.runId))];
			const { added, told } = await exclusive(runIds, async () => {
				const known =
					events.length > 0 ? await knownEvents(db, events) : new Set<string>();
				const fresh = new Map<string, LoggedEvent[]>();
				for (const e of events) {
					const key = eventKey(e);
					if (known.has(key)) continue;
					known.add(key);
					const list = fresh.get(e.runId) ?? [];
					list.push(unsaved(e));
					fresh.set(e.runId, list);
				}
				const facts: BatchItem<"sqlite">[] = [];
				for (const [runId, list] of fresh) {
					const values = await factsAfter(runId, list, writes.runs?.get(runId));
					facts.push(factsRow(db, runId, values));
				}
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
				const statements = [
					...before,
					...inserts,
					...facts,
					...(writes.after ?? []),
				];
				if (statements.length === 0) return { added: [], told: [] };
				const results = await db.batch(
					statements as unknown as [
						BatchItem<"sqlite">,
						...BatchItem<"sqlite">[],
					],
				);
				const added: LoggedEvent[] = [];
				const told: LandedEvent[] = [];
				const landedIn = new Map<string, number>();
				for (const [i] of inserts.entries()) {
					const [row] = results[before.length + i] as EventRow[];
					if (!row) continue;
					const logged = parseEventRow(row);
					keep(logged);
					added.push(logged);
					told.push(landedEvent(row, logged));
					const runId = row.runId as string;
					landedIn.set(runId, (landedIn.get(runId) ?? 0) + 1);
				}
				for (const [runId, list] of fresh) {
					if ((landedIn.get(runId) ?? 0) !== list.length) await refresh(runId);
				}
				return { added, told };
			});
			landed(told);
			return added;
		},

		filled(): Promise<number> {
			filling ??= fill();
			return filling;
		},

		forget(runIds: readonly string[]): void {
			for (const runId of runIds) {
				logs.delete(runId);
				loading.delete(runId);
				live.delete(runId);
				checkpoints.ended(runId, null);
				changed(runId);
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
