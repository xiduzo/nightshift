import type { Database } from "@nightshift/db";
import { agentSession, event, run, sessionSpend } from "@nightshift/db/schema";
import { eq, inArray, notInArray, or, sql } from "drizzle-orm";
import type { LiveSpend, SessionSpend } from "../state";

const SPEND_CHECKPOINT_MS = 60_000;

const STEP_CHANGES = new Set(["StepStarted", "StepEnded"]);

export function spendCheckpoints(
	db: Database,
	warn: (line: string, error: unknown) => void,
) {
	const keptAt = new Map<string, { runId: string; at: number }>();
	const written = new Set<string>();
	const unkept = new Map<string, Map<string, LiveSpend>>();

	function failed(error: unknown): void {
		warn("[engine] the spend so far of a session was not kept", error);
	}

	async function write(spend: LiveSpend): Promise<void> {
		const row = {
			sessionId: spend.sessionId,
			spaceId: spend.spaceId,
			runId: spend.runId,
			stepId: spend.stepId,
			walkerId: spend.walkerId,
			spent: JSON.stringify(spend.spent),
			at: spend.at,
		};
		await db
			.insert(sessionSpend)
			.values(row)
			.onConflictDoUpdate({
				target: sessionSpend.sessionId,
				set: { spent: row.spent, at: row.at, stepId: row.stepId },
			});
	}

	function keep(spend: LiveSpend): void {
		unkept.get(spend.runId)?.delete(spend.sessionId);
		keptAt.set(spend.sessionId, { runId: spend.runId, at: spend.at });
		written.add(spend.sessionId);
		write(spend).catch(failed);
	}

	let seeding: Promise<void> | undefined;

	async function seed(
		live: Map<string, Map<string, LiveSpend>>,
	): Promise<void> {
		for (const spend of await load()) {
			const run = live.get(spend.runId) ?? new Map<string, LiveSpend>();
			if (!run.has(spend.sessionId)) run.set(spend.sessionId, spend);
			live.set(spend.runId, run);
		}
	}

	async function load(): Promise<LiveSpend[]> {
		await db.delete(sessionSpend).where(
			or(
				inArray(
					sessionSpend.sessionId,
					db
						.select({ id: sql<string>`${event.sessionId}` })
						.from(event)
						.where(eq(event.type, "SessionEnded")),
				),
				inArray(
					sessionSpend.runId,
					db
						.select({ id: sql<string>`${event.runId}` })
						.from(event)
						.where(eq(event.type, "RunEnded")),
				),
				notInArray(sessionSpend.runId, db.select({ id: run.id }).from(run)),
				notInArray(
					sessionSpend.sessionId,
					db.select({ id: agentSession.id }).from(agentSession),
				),
			),
		);
		const rows = await db.select().from(sessionSpend);
		for (const row of rows) {
			keptAt.set(row.sessionId, { runId: row.runId, at: row.at });
			written.add(row.sessionId);
		}
		return rows.map((row) => ({
			spaceId: row.spaceId,
			runId: row.runId,
			stepId: row.stepId,
			sessionId: row.sessionId,
			walkerId: row.walkerId,
			spent: JSON.parse(row.spent) as SessionSpend,
			at: row.at,
		}));
	}

	return {
		seed(live: Map<string, Map<string, LiveSpend>>): Promise<void> {
			seeding ??= seed(live).catch((error: unknown) =>
				warn("[engine] the kept spends did not load", error),
			);
			return seeding;
		},

		spent(spend: LiveSpend): void {
			const last = keptAt.get(spend.sessionId);
			if (last === undefined) {
				keptAt.set(spend.sessionId, { runId: spend.runId, at: spend.at });
			} else if (spend.at - last.at >= SPEND_CHECKPOINT_MS) {
				keep(spend);
				return;
			}
			const run = unkept.get(spend.runId) ?? new Map<string, LiveSpend>();
			run.set(spend.sessionId, spend);
			unkept.set(spend.runId, run);
		},

		landed(runId: string, type: string): void {
			if (!STEP_CHANGES.has(type)) return;
			const run = unkept.get(runId);
			if (!run) return;
			unkept.delete(runId);
			for (const spend of run.values()) keep(spend);
		},

		ended(runId: string, sessionId: string | null): void {
			const ids = sessionId
				? [sessionId]
				: [...keptAt]
						.filter(([, each]) => each.runId === runId)
						.map(([id]) => id);
			const kept = ids.some((id) => written.has(id));
			if (sessionId) unkept.get(runId)?.delete(sessionId);
			else unkept.delete(runId);
			for (const id of ids) {
				keptAt.delete(id);
				written.delete(id);
			}
			if (!kept) return;
			db.delete(sessionSpend)
				.where(
					sessionId
						? eq(sessionSpend.sessionId, sessionId)
						: eq(sessionSpend.runId, runId),
				)
				.then(() => undefined, failed);
		},
	};
}
