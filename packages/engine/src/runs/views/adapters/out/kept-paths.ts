import type { Database } from "@nightshift/db";
import { event, run, runFacts } from "@nightshift/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { RunViews } from "../../application/ports";

export const KEPT_PATHS = 1_000;

const CHUNK = 500;

const BATCH = 4;

const LAST_SEQ = sql<
	number | null
>`(select max(${event.seq}) from ${event} where ${event.runId} = ${run.id})`;

const NO_VERSION: Version = { changeSeq: null, lastSeq: null };

const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve));

export type KeptPaths = RunViews["runPaths"];

export type WalkedPath =
	Awaited<ReturnType<KeptPaths>> extends Map<string, infer Path> ? Path : never;

export type LoadedPath = { path: WalkedPath; lasting: boolean };

export type LoadPaths = (
	runIds: readonly string[],
) => Promise<Map<string, LoadedPath>>;

type Version = { changeSeq: number | null; lastSeq: number | null };

type Kept = { path: WalkedPath; changeSeq: number; lastSeq: number };

export function keptPaths(
	db: Database,
	load: LoadPaths,
	size = KEPT_PATHS,
): KeptPaths {
	const kept = new Map<string, Kept>();

	async function inSpace(
		spaceId: string,
		runIds: readonly string[],
	): Promise<Map<string, Version>> {
		const seqs = new Map<string, Version>();
		for (let at = 0; at < runIds.length; at += CHUNK) {
			const rows = await db
				.select({
					runId: run.id,
					changeSeq: runFacts.changeSeq,
					lastSeq: LAST_SEQ,
				})
				.from(run)
				.leftJoin(runFacts, eq(runFacts.runId, run.id))
				.where(
					and(
						inArray(run.id, runIds.slice(at, at + CHUNK)),
						eq(run.spaceId, spaceId),
					),
				);
			for (const { runId, ...version } of rows) seqs.set(runId, version);
		}
		return seqs;
	}

	function keep(runId: string, entry: Kept): void {
		kept.delete(runId);
		if (kept.size >= size) {
			const [oldest] = kept.keys();
			if (oldest !== undefined) kept.delete(oldest);
		}
		kept.set(runId, entry);
	}

	return async (spaceId, runIds) => {
		const seqs = await inSpace(spaceId, runIds);
		const found = new Map<string, WalkedPath>();
		const missing: string[] = [];
		for (const runId of runIds) {
			const now = seqs.get(runId);
			if (!now) {
				kept.delete(runId);
				continue;
			}
			const known = kept.get(runId);
			if (
				!known ||
				known.changeSeq !== now.changeSeq ||
				known.lastSeq !== now.lastSeq
			) {
				kept.delete(runId);
				missing.push(runId);
				continue;
			}
			keep(runId, known);
			found.set(runId, known.path);
		}
		for (let at = 0; at < missing.length; at += BATCH) {
			if (at > 0) await nextTurn();
			const loaded = await load(missing.slice(at, at + BATCH));
			for (const [runId, { path, lasting }] of loaded) {
				found.set(runId, path);
				const { changeSeq, lastSeq } = seqs.get(runId) ?? NO_VERSION;
				if (lasting && changeSeq !== null && lastSeq !== null) {
					keep(runId, { path, changeSeq, lastSeq });
				}
			}
		}
		return found;
	};
}
