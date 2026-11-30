import {
	type Flow,
	type FlowNode,
	type OutcomeColor,
	outcomeColor,
	runsEach,
} from "@nightshift/flows";

import type { ItemSummary, RunDetail, StepSummary } from "@/shared/api";

export type ItemScope = { parentStepId: string; itemId: string | null } | null;

export type RunFlows = { flow: Flow; calledFlows: Record<string, Flow> };

export function scopeKey(scope: ItemScope): string {
	return scope ? `${scope.parentStepId}:${scope.itemId ?? ""}` : "";
}

export function sameScope(a: ItemScope, b: ItemScope): boolean {
	return scopeKey(a) === scopeKey(b);
}

export function stepsIn(
	steps: readonly StepSummary[],
	scope: ItemScope,
): StepSummary[] {
	const key = scopeKey(scope);
	return steps.filter((step) => scopeKey(step.scope) === key);
}

export function stepAtScope(
	steps: readonly StepSummary[],
	step: StepSummary,
	scope: ItemScope,
): StepSummary | undefined {
	const byId = new Map(steps.map((candidate) => [candidate.id, candidate]));
	const key = scopeKey(scope);
	let current: StepSummary | undefined = step;
	while (current) {
		if (scopeKey(current.scope) === key) return current;
		current = current.scope ? byId.get(current.scope.parentStepId) : undefined;
	}
	return undefined;
}

function flowOfStep(
	run: RunFlows,
	steps: readonly StepSummary[],
	step: StepSummary,
): Flow | undefined {
	if (!step.scope) return run.flow;
	const parent = steps.find((other) => other.id === step.scope?.parentStepId);
	return parent ? calledFlowOf(run, steps, parent) : undefined;
}

export function nodeOfStep(
	run: RunFlows,
	steps: readonly StepSummary[],
	step: StepSummary,
): FlowNode | undefined {
	return flowOfStep(run, steps, step)?.nodes.find(
		(candidate) => candidate.id === step.nodeId,
	);
}

export function stepOutcomeColor(
	run: RunFlows,
	steps: readonly StepSummary[],
	step: StepSummary,
): OutcomeColor | undefined {
	if (step.outcome === null) return undefined;
	const node = nodeOfStep(run, steps, step);
	return node ? outcomeColor(node, step.outcome) : undefined;
}

export function calledFlowName(
	run: RunFlows,
	steps: readonly StepSummary[],
	parentStep: StepSummary,
): string | undefined {
	const node = nodeOfStep(run, steps, parentStep);
	return node?.type === "call" ? node.flow : undefined;
}

export function stepRunsEach(
	run: RunFlows,
	steps: readonly StepSummary[],
	step: StepSummary,
): boolean {
	if (step.nodeType !== "call") return false;
	const node = nodeOfStep(run, steps, step);
	return node ? runsEach(node) : step.items.length > 0;
}

export function calledFlowOf(
	run: RunFlows,
	steps: readonly StepSummary[],
	parentStep: StepSummary,
): Flow | undefined {
	const name = calledFlowName(run, steps, parentStep);
	return name === undefined ? undefined : run.calledFlows[name];
}

export function itemsOf(
	step: StepSummary,
	steps: readonly StepSummary[],
): ItemSummary[] {
	const items = [...step.items];
	const known = new Set(items.map((item) => item.id));
	for (const other of steps) {
		const itemId = other.scope?.itemId;
		if (other.scope?.parentStepId !== step.id || itemId == null) continue;
		if (known.has(itemId)) continue;
		known.add(itemId);
		items.push({
			id: itemId,
			title: itemId,
			url: null,
			value: null,
			state: "running",
			branch: null,
			baseBranch: null,
			startedAt: other.startedAt,
			endedAt: null,
			reason: null,
		});
	}
	return items;
}

export function traversalsIn(
	run: Pick<RunDetail, "traversals" | "calledTraversals">,
	scope: ItemScope,
): Record<string, number> {
	if (!scope) return run.traversals;
	return (
		run.calledTraversals.find((entry) => sameScope(entry.scope, scope))
			?.traversals ?? {}
	);
}

export function scopeChain(
	steps: readonly StepSummary[],
	scope: ItemScope,
): { parentStep: StepSummary; itemId: string | null }[] {
	const chain: { parentStep: StepSummary; itemId: string | null }[] = [];
	let current = scope;
	while (current) {
		const parentStep = steps.find((step) => step.id === current?.parentStepId);
		if (!parentStep) break;
		chain.unshift({ parentStep, itemId: current.itemId });
		current = parentStep.scope;
	}
	return chain;
}

export function jsonOutput(value: unknown): unknown {
	if (typeof value === "object" && value !== null) return value;
	if (typeof value !== "string") return undefined;
	const text = value.trim();
	if (!(text.startsWith("{") || text.startsWith("["))) return undefined;
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
}

export type ClimbTry = {
	step: StepSummary;
	tier: string;
	try: number;
	confidence: number | null;
};

export function climbOf(
	steps: readonly StepSummary[],
	step: StepSummary,
): ClimbTry[] {
	const tierOf = (each: StepSummary) =>
		typeof each.outputs.tier === "string" ? each.outputs.tier : null;
	if (tierOf(step) === null) return [];
	const visits = stepsIn(steps, step.scope).filter(
		(each) => each.nodeId === step.nodeId && tierOf(each) !== null,
	);
	const at = visits.findIndex((each) => each.id === step.id);
	const climbs = (each: StepSummary | undefined) =>
		each !== undefined &&
		(each.outcome === "fail" ||
			each.outcome === "error" ||
			each.outcome === "try-again");
	let first = at;
	while (first > 0 && climbs(visits[first - 1])) first--;
	let last = at;
	while (last < visits.length - 1 && climbs(visits[last])) last++;
	const counts = new Map<string, number>();
	return visits.slice(first, last + 1).map((each) => {
		const tier = tierOf(each) ?? "";
		const count = (counts.get(tier) ?? 0) + 1;
		counts.set(tier, count);
		const confidence = each.outputs.confidence;
		return {
			step: each,
			tier,
			try: count,
			confidence: typeof confidence === "number" ? confidence : null,
		};
	});
}
