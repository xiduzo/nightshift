import type { Database } from "@nightshift/db";
import { runFacts } from "@nightshift/db/schema";
import { inArray } from "drizzle-orm";
import type { RunViews } from "../../application/ports";

export const KEPT_PATHS = 1_000;

const CHUNK = 500;

const BATCH = 4;

const nextTurn = () => new Promise<void>((resolve) => setImmediate(resolve));

export type KeptPaths = RunViews["runPaths"];

export type WalkedPath =
	Awaited<ReturnType<KeptPaths>> extends Map<string, infer Path> ? Path : never;

export type LoadedPath = { path: WalkedPath; lasting: boolean };

export type LoadPaths = (
	runIds: readonly string[],
) => Promise<Map<string, LoadedPath>>;

type Kept = { path: WalkedPath; changeSeq: number };

export function keptPaths(
	db: Database,
	load: LoadPaths,
	size = KEPT_PATHS,
): KeptPaths {
	const kept = new Map<string, Kept>();

	async function changeSeqs(
		runIds: readonly string[],
	): Promise<Map<string, number>> {
		const seqs = new Map<string, number>();
		for (let at = 0; at < runIds.length; at += CHUNK) {
			const rows = await db
				.select({ runId: runFacts.runId, changeSeq: runFacts.changeSeq })
				.from(runFacts)
				.where(inArray(runFacts.runId, runIds.slice(at, at + CHUNK)));
			for (const row of rows) seqs.set(row.runId, row.changeSeq);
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

	return async (runIds) => {
		const seqs = await changeSeqs(runIds);
		const found = new Map<string, WalkedPath>();
		const missing: string[] = [];
		for (const runId of runIds) {
			const known = kept.get(runId);
			if (!known || known.changeSeq !== seqs.get(runId)) {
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
				const changeSeq = seqs.get(runId);
				if (lasting && changeSeq !== undefined) {
					keep(runId, { path, changeSeq });
				}
			}
		}
		return found;
	};
}
