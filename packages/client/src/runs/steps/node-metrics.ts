import type { StepSummary } from "../types";
import type { KnownCost } from "../words";

export type TokenCounts = NonNullable<StepSummary["metrics"]>["tokens"];

export type NodeMetrics = {
	nodeId: string;
	visits: number;
	wallMs: number;
	open: boolean;
	agentMs: number;
	gateWaitMs: number;
	tokens: TokenCounts;
	cost: KnownCost;
};

const NO_TOKENS: TokenCounts = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
};

export function metricsByNode(
	steps: readonly Pick<
		StepSummary,
		| "nodeId"
		| "startedAt"
		| "endedAt"
		| "costUsd"
		| "costEstimated"
		| "costMissing"
		| "metrics"
	>[],
): NodeMetrics[] {
	const byNode = new Map<string, NodeMetrics>();
	for (const step of steps) {
		const node = byNode.get(step.nodeId) ?? {
			nodeId: step.nodeId,
			visits: 0,
			wallMs: 0,
			open: false,
			agentMs: 0,
			gateWaitMs: 0,
			tokens: NO_TOKENS,
			cost: { costUsd: 0, costEstimated: false, costMissing: 0 },
		};
		const { metrics } = step;
		const { tokens } = metrics;
		byNode.set(step.nodeId, {
			...node,
			visits: node.visits + 1,
			wallMs: node.wallMs + (metrics.wallMs ?? 0),
			open: node.open || step.endedAt === null,
			agentMs: node.agentMs + metrics.agentMs,
			gateWaitMs: node.gateWaitMs + metrics.gateWaitMs,
			tokens: {
				input: node.tokens.input + tokens.input,
				output: node.tokens.output + tokens.output,
				cacheRead: node.tokens.cacheRead + tokens.cacheRead,
				cacheWrite: node.tokens.cacheWrite + tokens.cacheWrite,
			},
			cost: {
				costUsd: node.cost.costUsd + step.costUsd,
				costEstimated: Boolean(node.cost.costEstimated || step.costEstimated),
				costMissing: (node.cost.costMissing ?? 0) + step.costMissing,
			},
		});
	}
	return [...byNode.values()];
}
