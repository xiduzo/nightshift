import type { Database } from "@nightshift/db";
import { event, run, runFacts } from "@nightshift/db/schema";
import { Refusal } from "@nightshift/refusal";
import { and, eq, inArray, isNull, ne, or, sql } from "drizzle-orm";
import { RUN_NOT_FOUND, type RunRow } from "../run-row";
import type { RunState } from "../state";

export type RunFlows = Pick<RunRow, "flow" | "bodyFlows">;

export type ListFacts = {
	version: number;
	of(run: RunState, flows: () => Promise<RunFlows>): Promise<unknown>;
};

const CHUNK = 500;

export function chunksOf<T>(items: readonly T[], size = CHUNK): T[][] {
	const chunks: T[][] = [];
	for (let at = 0; at < items.length; at += size) {
		chunks.push(items.slice(at, at + size));
	}
	return chunks;
}

export type FactsValues = {
	version: number;
	status: string;
	lastAt: number | null;
	wakeAt: number | null;
	test: boolean;
	facts: string;
	openParts: number;
};

export async function factsOf(
	facts: ListFacts,
	state: RunState,
	flows: () => Promise<RunFlows>,
): Promise<FactsValues> {
	return {
		version: facts.version,
		status: state.status,
		lastAt: state.lastAt,
		wakeAt: state.sleep?.until ?? null,
		test: state.test !== null,
		facts: JSON.stringify(await facts.of(state, flows)),
		openParts: openPartsOf(state),
	};
}

function openPartsOf(state: RunState): number {
	let open = 0;
	for (const step of state.steps.values()) if (step.endedAt === null) open++;
	for (const session of state.sessions.values()) {
		if (session.ending === null) open++;
	}
	return open;
}

const NEXT_CHANGE = sql<number>`(select coalesce(max(${runFacts.changeSeq}), 0) + 1 from ${runFacts})`;

export function factsRow(db: Database, runId: string, values: FactsValues) {
	const written = { ...values, changeSeq: NEXT_CHANGE };
	return db
		.insert(runFacts)
		.values({ runId, ...written })
		.onConflictDoUpdate({ target: runFacts.runId, set: written });
}

export async function readFlows(
	db: Database,
	runId: string,
): Promise<RunFlows> {
	const [row] = await db
		.select({ flow: run.flow, bodyFlows: run.bodyFlows })
		.from(run)
		.where(eq(run.id, runId));
	if (!row) throw new Refusal("not-found", RUN_NOT_FOUND);
	return row;
}

export async function runsWithoutFacts(
	db: Database,
	version: number,
): Promise<string[]> {
	const rows = await db
		.select({ id: run.id })
		.from(run)
		.leftJoin(runFacts, eq(runFacts.runId, run.id))
		.where(or(isNull(runFacts.runId), ne(runFacts.version, version)));
	return rows.map((row) => row.id);
}

export const eventKey = (e: { walkerId: string; walkerSeq: number }) =>
	`${e.walkerId}\n${e.walkerSeq}`;

export async function knownEvents(
	db: Database,
	events: readonly { walkerId: string; walkerSeq: number }[],
): Promise<Set<string>> {
	const byWalker = new Map<string, number[]>();
	for (const e of events) {
		const seqs = byWalker.get(e.walkerId) ?? [];
		seqs.push(e.walkerSeq);
		byWalker.set(e.walkerId, seqs);
	}
	const known = new Set<string>();
	for (const [walkerId, seqs] of byWalker) {
		for (const chunk of chunksOf(seqs)) {
			const rows = await db
				.select({ walkerId: event.walkerId, walkerSeq: event.walkerSeq })
				.from(event)
				.where(
					and(eq(event.walkerId, walkerId), inArray(event.walkerSeq, chunk)),
				);
			for (const row of rows) known.add(eventKey(row));
		}
	}
	return known;
}
