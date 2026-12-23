import type { Database } from "@nightshift/db";
import { event, run } from "@nightshift/db/schema";
import { instant } from "@nightshift/time";
import { inArray, max } from "drizzle-orm";
import {
	type RunLog,
	type RunRow,
	type RunState,
	selectRunRows,
} from "../../../../log";
import {
	deriveSteps,
	deriveTraversals,
	flowCopiesOf,
	listedFacts,
	runFacts,
	shownRunFlow,
} from "../../../../read";
import type { LoadedPath, LoadPaths, WalkedPath } from "./kept-paths";

type Walked = Pick<WalkedPath, "steps" | "traversals"> & {
	facts: ReturnType<typeof runFacts>;
	ended: boolean;
	lastSeq: number;
};

function walkedOf(state: RunState): Walked {
	return {
		steps: deriveSteps(state).map((step) => ({
			id: step.id,
			nodeId: step.nodeId,
			startedAt: step.startedAt,
			endedAt: step.endedAt,
			outcome: step.outcome,
			costUsd: step.cost.usd,
			gate: step.gate ? { openedAt: step.gate.openedAt } : null,
			scope: step.scope ? { parentStepId: step.scope.parentStepId } : null,
		})),
		traversals: deriveTraversals(state),
		facts: runFacts(state),
		ended: state.end !== null,
		lastSeq: state.lastSeq,
	};
}

function endNodesOf(row: Pick<RunRow, "flow">): string[] {
	return shownRunFlow(row)
		.flow.nodes.filter((node) => node.type === "end")
		.map((node) => node.id);
}

export function loadRunPaths(db: Database, log: RunLog): LoadPaths {
	return async (runIds) => {
		const ids = [...runIds];
		const rows = await selectRunRows(db).where(inArray(run.id, ids));
		const walked = await log.derive(ids, walkedOf);
		const stored = await db
			.select({ runId: event.runId, seq: max(event.seq) })
			.from(event)
			.where(inArray(event.runId, ids))
			.groupBy(event.runId);
		const storedSeq = new Map(stored.map((row) => [row.runId, row.seq]));
		const endNodes = new Map<string, string[]>();
		const loaded = new Map<string, LoadedPath>();
		for (const row of rows) {
			const walk = walked.get(row.id);
			if (!walk) continue;
			const ends = endNodes.get(row.flow) ?? endNodesOf(row);
			endNodes.set(row.flow, ends);
			const facts = listedFacts(walk.facts, () => flowCopiesOf(row));
			loaded.set(row.id, {
				path: {
					status: facts.status,
					endedAt: facts.endedAt,
					lastActivityAt: facts.lastAt ?? instant(row.createdAt),
					costUsd: facts.costUsd,
					cleaner: facts.hour?.cleaner ?? null,
					metrics: {
						...(facts.metrics.models ? { models: facts.metrics.models } : {}),
						...(facts.metrics.computer
							? { computer: facts.metrics.computer }
							: {}),
					},
					flowRevision: row.flowRevision,
					endNodes: ends,
					traversals: walk.traversals,
					steps: walk.steps,
				},
				lasting: walk.ended && storedSeq.get(row.id) === walk.lastSeq,
			});
		}
		return loaded;
	};
}
