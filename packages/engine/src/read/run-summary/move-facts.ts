import type { Database } from "@nightshift/db";
import { run, runFacts } from "@nightshift/db/schema";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { AnsweredBy, DerivedStep } from "../../log";

export type StepAsk = {
	nodeId: string;
	prompt: string;
	outcome: string;
	usd: number;
};

export type GateEnd = {
	nodeId: string;
	by: AnsweredBy | null;
	deadline: boolean;
};

export type MoveFacts = { asks: StepAsk[]; gates: GateEnd[] };

const NO_ANSWER = new Set(["error", "stopped", "interrupted"]);

function askOf(step: DerivedStep): StepAsk | null {
	if (step.nodeType !== "agent" || step.error !== null) return null;
	if (step.outcome === null || NO_ANSWER.has(step.outcome)) return null;
	const first = step.sessions[0];
	if (!first || first.resumeSessionId !== null) return null;
	return {
		nodeId: step.nodeId,
		prompt: first.promptKey,
		outcome: step.outcome,
		usd: step.cost.usd,
	};
}

function gateEndsOf(step: DerivedStep): GateEnd[] {
	const last = new Map<number, GateEnd>();
	for (const wait of step.gateWaits) {
		if (wait.ask || wait.to === null) continue;
		last.set(wait.opening, {
			nodeId: step.nodeId,
			by: wait.answeredBy,
			deadline: step.gate?.deadline != null,
		});
	}
	return [...last.values()];
}

export function moveFacts(steps: readonly DerivedStep[]): MoveFacts {
	return {
		asks: steps.flatMap((step) => askOf(step) ?? []),
		gates: steps.flatMap(gateEndsOf),
	};
}

const CHUNK = 500;

export async function storedMoveFacts(
	db: Database,
	spaceId: string,
	runIds: readonly string[],
): Promise<Map<string, MoveFacts>> {
	const found = new Map<string, MoveFacts>();
	for (let at = 0; at < runIds.length; at += CHUNK) {
		const rows = await db
			.select({
				runId: runFacts.runId,
				moves: sql<string | null>`json_extract(${runFacts.facts}, '$.moves')`,
			})
			.from(runFacts)
			.innerJoin(run, eq(run.id, runFacts.runId))
			.where(
				and(
					eq(run.spaceId, spaceId),
					inArray(runFacts.runId, runIds.slice(at, at + CHUNK)),
				),
			);
		for (const row of rows) {
			if (row.moves) found.set(row.runId, JSON.parse(row.moves));
		}
	}
	return found;
}
