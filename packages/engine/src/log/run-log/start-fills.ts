import { copyDatabaseBeside, type Database, runBatch } from "@nightshift/db";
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
	exclusive<T>(runIds: readonly string[], fn: () => Promise<T>): Promise<T>;
	readRuns(runIds: readonly string[]): Promise<LoggedEvent[]>;
	reread(runId: string): Promise<void>;
	warn(line: string, error: unknown): void;
};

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
	return sql`json_set(${event.payload}, '$.costUsd', ${fix.costUsd}, '$.costSource', 'estimated')`;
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
		if (!mark || mark.correctedAt !== null) return null;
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
		for (const runId of candidates) {
			await turn();
			const found = await fixesOf(runId, through);
			done.unpriced += found.unpriced;
			if (found.fixes.length > 0) wrong.push(runId);
		}
		if (wrong.length > 0) {
			done.copy = await copyDatabaseBeside(db, COPY_NAME, now());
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
