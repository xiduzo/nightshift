import {
	type Database,
	heldCopyBeside,
	NoRoomForCopy,
	releaseHeldCopy,
	runBatch,
} from "@nightshift/db";
import { event, sessionCostCorrected } from "@nightshift/db/schema";
import { now } from "@nightshift/time";
import { and, asc, eq, gt, isNotNull, lte, sql } from "drizzle-orm";
import { groupByRun, type LoggedEvent } from "../events";
import { foldRun } from "../state";
import {
	type CostFix,
	continuedCostFixes,
	type TokenPrice,
	withCostFixes,
} from "./continued-costs";
import {
	chunksOf,
	type factsCheck,
	factsOf,
	factsRow,
	foldedFacts,
	type ListFacts,
	readFlows,
} from "./list-facts";

const FILL_CHUNK = 50;
const START_PAGE = 1000;
const COPY_NAME = "session-cost-corrected";
const NO_FILE = "none, the database is in memory";

const turn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export type CostCorrection = {
	events: number;
	runs: number;
	wasUsd: number;
	nowUsd: number;
	byGrowth: number;
	byTokens: number;
	unpriced: number;
	copy: string | null;
};

type Deps = {
	db: Database;
	facts: ListFacts;
	check: ReturnType<typeof factsCheck>;
	price: TokenPrice;
	room?: (folder: string) => Promise<number>;
	exclusive<T>(runIds: readonly string[], fn: () => Promise<T>): Promise<T>;
	readRuns(runIds: readonly string[]): Promise<LoggedEvent[]>;
	reread(runId: string): Promise<void>;
	warn(line: string, error: unknown): void;
};

class NoCopy extends Error {
	constructor(
		readonly rows: number,
		readonly why: unknown,
	) {
		super("no copy of the database");
	}
}

const megabytes = (bytes: number) => Math.ceil(bytes / 1_000_000);

function noCopyLine({ rows, why }: NoCopy): string {
	const what = `Night Shift did not correct the cost of ${rows} continued agent sessions, because it could not copy the database first.`;
	const then = "The costs stay as they are until then.";
	if (why instanceof NoRoomForCopy) {
		return `${what} The copy needs ${megabytes(why.needed)} MB, and the disk of ${why.folder} has ${megabytes(why.free)} MB free. Free the space, then start Night Shift again. ${then}`;
	}
	const reason = (why instanceof Error ? why.message : String(why)).replace(
		/\.?$/,
		".",
	);
	return `${what} The reason: ${reason} Fix that, then start Night Shift again. ${then}`;
}

const resumeId = sql`json_extract(${event.payload}, '$.resumeSessionId')`;

async function runsWithContinuedSessions(
	db: Database,
	through: number,
): Promise<string[]> {
	const runIds = new Set<string>();
	let after = 0;
	for (;;) {
		const page = await db
			.select({ seq: event.seq, runId: event.runId, resumed: resumeId })
			.from(event)
			.where(
				and(
					eq(event.type, "SessionStarted"),
					gt(event.seq, after),
					lte(event.seq, through),
					isNotNull(event.runId),
				),
			)
			.orderBy(asc(event.seq))
			.limit(START_PAGE);
		for (const row of page) {
			if (row.resumed !== null && row.runId) runIds.add(row.runId);
		}
		const last = page.at(-1);
		if (!last || page.length < START_PAGE) return [...runIds];
		after = last.seq;
		await turn();
	}
}

function fixedPayload(fix: CostFix) {
	return sql`json_set(${event.payload}, '$.costUsd', json(${JSON.stringify(fix.costUsd)}), '$.costSource', 'estimated')`;
}

export function startFills(deps: Deps) {
	const { db, check, warn } = deps;

	async function fixesOf(runId: string, through: number) {
		const events = await deps.readRuns([runId]);
		return { events, ...continuedCostFixes(events, through, deps.price) };
	}

	async function correctRun(runId: string, through: number) {
		return deps.exclusive([runId], async () => {
			const { events, fixes } = await fixesOf(runId, through);
			if (fixes.length === 0) return fixes;
			const state = foldRun(withCostFixes(events, fixes));
			const values = await factsOf(deps.facts, state, () =>
				readFlows(db, runId),
			);
			await runBatch(db, [
				...fixes.map((fix) =>
					db
						.update(event)
						.set({ payload: fixedPayload(fix) })
						.where(and(eq(event.seq, fix.seq), eq(event.type, "SessionEnded"))),
				),
				factsRow(db, runId, values),
			]);
			await deps.reread(runId);
			return fixes;
		});
	}

	async function correct(): Promise<CostCorrection | null> {
		const [mark] = await db.select().from(sessionCostCorrected);
		if (!mark) return null;
		if (mark.correctedAt !== null) {
			await releaseHeldCopy(db, COPY_NAME);
			return null;
		}
		const { through } = mark;
		const candidates = await runsWithContinuedSessions(db, through);
		const done: CostCorrection = {
			events: 0,
			runs: 0,
			wasUsd: 0,
			nowUsd: 0,
			byGrowth: 0,
			byTokens: 0,
			unpriced: 0,
			copy: null,
		};
		const wrong: string[] = [];
		let rows = 0;
		for (const runId of candidates) {
			await turn();
			const found = await fixesOf(runId, through);
			done.unpriced += found.unpriced;
			rows += found.fixes.length;
			if (found.fixes.length > 0) wrong.push(runId);
		}
		if (wrong.length > 0) {
			await heldCopyBeside(db, COPY_NAME, now(), deps.room).catch(
				(error: unknown) => {
					throw new NoCopy(rows, error);
				},
			);
		}
		for (const runId of wrong) {
			await turn();
			const fixes = await correctRun(runId, through);
			if (fixes.length > 0) done.runs++;
			for (const fix of fixes) {
				done.events++;
				done.wasUsd += fix.was;
				done.nowUsd += fix.costUsd;
				if (fix.by === "growth") done.byGrowth++;
				else done.byTokens++;
			}
		}
		await db
			.update(sessionCostCorrected)
			.set({ correctedAt: now() })
			.where(eq(sessionCostCorrected.id, mark.id));
		done.copy = (await releaseHeldCopy(db, COPY_NAME)) ?? NO_FILE;
		return done;
	}

	let correcting: Promise<void> | undefined;
	function corrected(): Promise<void> {
		correcting ??= correct().then(
			(done) => {
				if (!done || done.events === 0) return;
				console.info(
					`Correction ${COPY_NAME}: gave ${done.events} SessionEnded events of continued agent sessions in ${done.runs} runs the cost of their own session. They held the running total of the agent. Their sum went from $${done.wasUsd.toFixed(2)} to $${done.nowUsd.toFixed(2)}. ${done.byGrowth} took the growth of the reported total, and ${done.byTokens} the price of their tokens. ${done.unpriced} more keep their value, because their tokens have no price. A corrected cost is marked as estimated. The copy of the database: ${done.copy}`,
				);
			},
			(error: unknown) => {
				if (error instanceof NoCopy) {
					console.warn(noCopyLine(error));
					return;
				}
				warn(
					"[engine] could not correct the cost of continued sessions, the next start tries again",
					error,
				);
			},
		);
		return correcting;
	}

	async function fill(): Promise<number> {
		await corrected();
		const stale = await check.withoutFacts();
		let whole = true;
		for (const chunk of chunksOf(stale, FILL_CHUNK)) {
			await turn();
			await deps
				.exclusive(chunk, async () => {
					const byRun = groupByRun(await deps.readRuns(chunk));
					await runBatch(db, await foldedFacts(db, deps.facts, byRun, chunk));
				})
				.catch((error: unknown) => {
					whole = false;
					warn("[engine] could not write the list facts of some runs", error);
				});
		}
		if (whole) await check.filled();
		return stale.length;
	}

	let filling: Promise<number> | undefined;
	return {
		corrected,
		filled(): Promise<number> {
			filling ??= fill();
			return filling;
		},
	};
}
