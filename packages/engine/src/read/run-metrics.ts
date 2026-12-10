import type { JsonValue } from "@nightshift/flows";
import { addComputerEnergy, type ComputerEnergy } from "../contract";
import {
	type CostTally,
	type DerivedSession,
	type DerivedStep,
	type RunScore,
	type RunState,
	runScore,
	type StepSleep,
} from "../log";
import type { RunRung } from "./ladder";

export type TokenCounts = {
	input: number;
	output: number;
	cacheRead: number;
	cacheWrite: number;
};

export type CostBasis = "billed" | "estimated" | "unknown";

export type RunMetrics = {
	wallMs: number | null;
	agentMs: number;
	gateWaitMs: number;
	tokens: TokenCounts;
	models?: Record<string, TokenCounts>;
	computer?: ComputerEnergy;
	costBasis: CostBasis;
	prUrl: string | null;
	knowledge?: KnowledgeCounts;
	scores?: RunScore[];
	ladder?: RunRung[];
};

export function deriveScores(run: RunState): RunScore[] {
	return run.scores.map(runScore);
}

export type KnowledgeCounts = {
	searches: number;
	reads: number;
	byFile: number;
};

export function knowledgeCounts(
	uses: DerivedStep["knowledge"],
): KnowledgeCounts {
	const counts = { searches: 0, reads: 0, byFile: 0 };
	for (const use of uses) {
		if (use.type === "KnowledgeSearched") counts.searches++;
		else if (use.payload.way === "file") counts.byFile++;
		else counts.reads++;
	}
	return counts;
}

function knowledgeField(knowledge: KnowledgeCounts) {
	return knowledge.searches + knowledge.reads + knowledge.byFile > 0
		? { knowledge }
		: {};
}

const NO_TOKENS: TokenCounts = {
	input: 0,
	output: 0,
	cacheRead: 0,
	cacheWrite: 0,
};

function addTokens(a: TokenCounts, b: TokenCounts): TokenCounts {
	return {
		input: a.input + b.input,
		output: a.output + b.output,
		cacheRead: a.cacheRead + b.cacheRead,
		cacheWrite: a.cacheWrite + b.cacheWrite,
	};
}

type ByModel = Record<string, TokenCounts>;

function addModel(byModel: ByModel, model: string, tokens: TokenCounts): void {
	if (tokens.input + tokens.output + tokens.cacheRead + tokens.cacheWrite === 0)
		return;
	byModel[model] = addTokens(byModel[model] ?? NO_TOKENS, tokens);
}

function modelsField(byModel: ByModel) {
	return Object.keys(byModel).length > 0 ? { models: byModel } : {};
}

export function costBasis(cost: CostTally): CostBasis {
	if (cost.missing > 0) return "unknown";
	return cost.estimated ? "estimated" : "billed";
}

export function sessionTokens(session: DerivedSession): TokenCounts {
	const usage = session.ending?.usage ?? session.spent?.usage;
	if (!usage) return NO_TOKENS;
	return {
		input: usage.inputTokens,
		output: usage.outputTokens,
		cacheRead: usage.cacheReadTokens ?? 0,
		cacheWrite: usage.cacheWriteTokens ?? 0,
	};
}

function sessionTime(session: DerivedSession, step: DerivedStep): number {
	const end = session.endedAt ?? step.endedAt ?? session.lastAt;
	return Math.max(end - session.startedAt, 0);
}

function closedTime(spans: readonly StepSleep[]): number {
	return spans.reduce(
		(sum, { from, to }) => (to === null ? sum : sum + Math.max(to - from, 0)),
		0,
	);
}

const PULL_REQUEST = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/pull\/\d+\/?$/;

function pullRequestIn(value: JsonValue): string | null {
	if (typeof value === "string") {
		const text = value.trim();
		return PULL_REQUEST.test(text) ? text : null;
	}
	if (value === null || typeof value !== "object") return null;
	for (const item of Array.isArray(value) ? value : Object.values(value)) {
		const found = pullRequestIn(item);
		if (found) return found;
	}
	return null;
}

export function pullRequestOf(
	outputs: Readonly<Record<string, JsonValue>>,
): string | null {
	for (const [name, value] of Object.entries(outputs)) {
		if (name === "log_tail") continue;
		const found = pullRequestIn(value);
		if (found) return found;
	}
	const log = outputs.log_tail;
	if (typeof log !== "string") return null;
	return pullRequestIn(log.trim().split("\n").at(-1) ?? "");
}

export function stepMetrics(step: DerivedStep): RunMetrics {
	let tokens = NO_TOKENS;
	let agentMs = 0;
	const byModel: ByModel = {};
	for (const session of step.sessions) {
		const used = sessionTokens(session);
		tokens = addTokens(tokens, used);
		addModel(byModel, session.model ?? "", used);
		agentMs += sessionTime(session, step);
	}
	return {
		wallMs: step.endedAt === null ? null : step.endedAt - step.startedAt,
		agentMs,
		gateWaitMs: closedTime(step.gateWaits),
		tokens,
		...modelsField(byModel),
		...(step.computer ? { computer: step.computer } : {}),
		costBasis: costBasis(step.cost),
		prUrl: step.endedAt === null ? null : pullRequestOf(step.outputs),
		...knowledgeField(knowledgeCounts(step.knowledge)),
	};
}

export function runMetrics(
	steps: readonly DerivedStep[],
	cost: CostTally,
	startedAt: number | null,
	endedAt: number | null,
	scores: RunScore[] = [],
	storedUrl: string | null = null,
): RunMetrics {
	let tokens = NO_TOKENS;
	let agentMs = 0;
	let gateWaitMs = 0;
	let prUrl: string | null = null;
	let prAt = Number.NEGATIVE_INFINITY;
	const knowledge: KnowledgeCounts = { searches: 0, reads: 0, byFile: 0 };
	const byModel: ByModel = {};
	let computer: RunMetrics["computer"];
	for (const step of steps) {
		const metrics = stepMetrics(step);
		if (metrics.computer) {
			computer = addComputerEnergy(computer, metrics.computer);
		}
		for (const [model, used] of Object.entries(metrics.models ?? {})) {
			addModel(byModel, model, used);
		}
		knowledge.searches += metrics.knowledge?.searches ?? 0;
		knowledge.reads += metrics.knowledge?.reads ?? 0;
		knowledge.byFile += metrics.knowledge?.byFile ?? 0;
		tokens = addTokens(tokens, metrics.tokens);
		agentMs += metrics.agentMs;
		gateWaitMs += metrics.gateWaitMs;
		if (metrics.prUrl && step.endedAt !== null && step.endedAt >= prAt) {
			prUrl = metrics.prUrl;
			prAt = step.endedAt;
		}
	}
	return {
		wallMs:
			startedAt === null || endedAt === null
				? null
				: Math.max(endedAt - startedAt, 0),
		agentMs,
		gateWaitMs,
		tokens,
		...modelsField(byModel),
		...(computer ? { computer } : {}),
		costBasis: costBasis(cost),
		prUrl: storedUrl ?? prUrl,
		...knowledgeField(knowledge),
		scores,
	};
}
