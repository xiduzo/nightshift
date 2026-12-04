import type { Database } from "@nightshift/db";
import { runFacts } from "@nightshift/db/schema";
import { gt, inArray, max } from "drizzle-orm";
import type { ListedFacts } from "../../../../read";

export const KEPT_RUNS = 20_000;

const CHUNK = 500;

type Kept = { facts: ListedFacts; read: number };

export type KeptFacts = (
	runIds: readonly string[],
) => Promise<Map<string, ListedFacts>>;

export function keptFacts(db: Database, size = KEPT_RUNS): KeptFacts {
	const kept = new Map<string, Kept>();
	let seen: number | null = null;
	let reads = 0;

	async function catchUp(): Promise<void> {
		const since = seen;
		if (since === null) {
			const [row] = await db
				.select({ top: max(runFacts.changeSeq) })
				.from(runFacts);
			seen = row?.top ?? 0;
			return;
		}
		const changed = await db
			.select({
				runId: runFacts.runId,
				facts: runFacts.facts,
				changeSeq: runFacts.changeSeq,
			})
			.from(runFacts)
			.where(gt(runFacts.changeSeq, since));
		let top = since;
		for (const row of changed) {
			const known = kept.get(row.runId);
			if (known) known.facts = JSON.parse(row.facts) as ListedFacts;
			top = Math.max(top, row.changeSeq);
		}
		seen = Math.max(seen ?? 0, top);
	}

	function keep(runId: string, facts: ListedFacts, read: number): void {
		if (kept.size >= size) {
			const [oldest] = kept;
			if (!oldest || oldest[1].read === read) return;
			kept.delete(oldest[0]);
		}
		kept.set(runId, { facts, read });
	}

	return async (runIds) => {
		await catchUp();
		const read = ++reads;
		const found = new Map<string, ListedFacts>();
		const missing: string[] = [];
		for (const runId of runIds) {
			const known = kept.get(runId);
			if (!known) {
				missing.push(runId);
				continue;
			}
			kept.delete(runId);
			known.read = read;
			kept.set(runId, known);
			found.set(runId, known.facts);
		}
		for (let at = 0; at < missing.length; at += CHUNK) {
			const rows = await db
				.select({ runId: runFacts.runId, facts: runFacts.facts })
				.from(runFacts)
				.where(inArray(runFacts.runId, missing.slice(at, at + CHUNK)));
			for (const row of rows) {
				const facts = JSON.parse(row.facts) as ListedFacts;
				found.set(row.runId, facts);
				keep(row.runId, facts, read);
			}
		}
		return found;
	};
}
