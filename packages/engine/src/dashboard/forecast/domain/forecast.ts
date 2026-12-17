import type { Flow } from "@nightshift/flows";

export const FORECAST_RUNS = 20;
export const RANGE_AT = 3;
export const ONE_TIME_AT = 10;
const MAX_WALK = 50;

export type ForecastStep = {
	nodeId: string;
	startedAt: number;
	endedAt: number | null;
	outcome: string | null;
	scope: { parentStepId: string } | null;
	gate: { openedAt: number } | null;
};

export type TimeRange = {
	min: number;
	median: number;
	max: number;
	count: number;
};

export type ForecastRun = {
	createdAt: number;
	endedAt: number;
	sameFlow: boolean;
	steps: readonly ForecastStep[];
};

export type ForecastBasis = "none" | "last" | "range" | "usual";
export type RouteKind = "ahead" | "back";

export type ForecastGate = { nodeId: string; lastAsked: boolean | null };

export type ForecastRoute = {
	outcome: string;
	from: string;
	to: string;
	kind: RouteKind;
	ends: boolean;
	gate: ForecastGate | null;
	steps: number | null;
	leftMs: TimeRange | null;
	extraMs: TimeRange | null;
	lastTimes: number | null;
	lastTry: number | null;
};

export type FlowChange = { at: number; runsBefore: number };

export type RunForecast = {
	basis: ForecastBasis;
	runs: number;
	changed: FlowChange | null;
	nodeId: string | null;
	nodeStartedAt: number | null;
	stepAt: number;
	stepsTotal: number | null;
	lastMs: number | null;
	stepMs: TimeRange | null;
	lastStepMs: number | null;
	leftMs: TimeRange | null;
	aheadMs: number[];
	routes: ForecastRoute[];
};

type Graph = Pick<Flow, "nodes" | "edges">;

export function basisOf(runs: number): ForecastBasis {
	if (runs === 0) return "none";
	if (runs < RANGE_AT) return "last";
	if (runs < ONE_TIME_AT) return "range";
	return "usual";
}

export function runForecast(
	run: { steps: readonly ForecastStep[] },
	flow: Graph,
	history: readonly ForecastRun[],
	revisionAt: number | null,
): RunForecast {
	const same = history.filter((past) => past.sameFlow);
	const used = same.length >= RANGE_AT ? same : history;
	const runsBefore = used.length - used.filter((past) => past.sameFlow).length;
	const top = run.steps.filter((step) => step.scope === null);
	const current = top.at(-1) ?? null;
	const nodeId = current?.nodeId ?? null;
	const last = used[0];
	const stepTimes = nodeId === null ? [] : stepTimesOf(used, nodeId);
	return {
		basis: basisOf(used.length),
		runs: used.length,
		changed:
			runsBefore > 0 && revisionAt !== null
				? { at: revisionAt, runsBefore }
				: null,
		nodeId,
		nodeStartedAt: current?.startedAt ?? null,
		stepAt: top.length,
		stepsTotal: stepsTotalOf(top.length, nodeId, flow, used),
		lastMs: last ? workMs(last, last.createdAt) : null,
		stepMs: rangeOf(stepTimes.map((time) => time.ms)),
		lastStepMs: stepTimes.find((time) => time.run === last)?.ms ?? null,
		leftMs: nodeId === null ? null : rangeOf(leftOf(used, nodeId, () => true)),
		aheadMs: nodeId === null ? [] : aheadOf(used, nodeId),
		routes: nodeId === null ? [] : routesOf(nodeId, top, flow, used),
	};
}

function topSteps(run: ForecastRun): ForecastStep[] {
	return run.steps.filter((step) => step.scope === null);
}

function stepsTotalOf(
	stepAt: number,
	nodeId: string | null,
	flow: Graph,
	runs: readonly ForecastRun[],
): number | null {
	if (runs.length > 0) {
		const usual = rangeOf(runs.map((past) => topSteps(past).length));
		return Math.max(stepAt, Math.round(usual?.median ?? 0));
	}
	if (nodeId === null) return null;
	const ahead = hops(flow, nodeId, (at) => outOf(flow, at).length === 0);
	return ahead === null ? null : stepAt - 1 + ahead;
}

function gateMs(
	steps: readonly ForecastStep[],
	from: number,
	until = Number.POSITIVE_INFINITY,
): number {
	let ms = 0;
	for (const step of steps) {
		if (!step.gate || step.endedAt === null) continue;
		if (step.gate.openedAt < from || step.endedAt > until) continue;
		ms += step.endedAt - step.gate.openedAt;
	}
	return ms;
}

function workMs(run: ForecastRun, from: number): number {
	return Math.max(0, run.endedAt - from - gateMs(run.steps, from));
}

function spanMs(run: ForecastRun, from: number, until: number): number {
	return Math.max(0, until - from - gateMs(run.steps, from, until));
}

function firstAt(run: ForecastRun, nodeId: string): ForecastStep | undefined {
	return run.steps.find(
		(step) => step.scope === null && step.nodeId === nodeId,
	);
}

function stepTimesOf(
	runs: readonly ForecastRun[],
	nodeId: string,
): { run: ForecastRun; ms: number }[] {
	const times: { run: ForecastRun; ms: number }[] = [];
	for (const run of runs) {
		const step = firstAt(run, nodeId);
		if (!step || step.endedAt === null) continue;
		times.push({ run, ms: spanMs(run, step.startedAt, step.endedAt) });
	}
	return times;
}

function leftOf(
	runs: readonly ForecastRun[],
	nodeId: string,
	took: (run: ForecastRun) => boolean,
): number[] {
	const left: number[] = [];
	for (const run of runs) {
		const step = firstAt(run, nodeId);
		if (step && took(run)) left.push(workMs(run, step.startedAt));
	}
	return left;
}

function aheadOf(runs: readonly ForecastRun[], nodeId: string): number[] {
	const middle = rangeOf(leftOf(runs, nodeId, () => true))?.median;
	if (middle === undefined) return [];
	let closest: { run: ForecastRun; gap: number } | null = null;
	for (const run of runs) {
		const step = firstAt(run, nodeId);
		if (!step) continue;
		const gap = Math.abs(workMs(run, step.startedAt) - middle);
		if (!closest || gap < closest.gap) closest = { run, gap };
	}
	if (!closest) return [];
	const { run } = closest;
	const steps = topSteps(run);
	const start = steps.findIndex((step) => step.nodeId === nodeId);
	return steps
		.slice(start + 1)
		.map((step) => spanMs(run, step.startedAt, step.endedAt ?? run.endedAt));
}

function outOf(flow: Graph, nodeId: string): Flow["edges"] {
	return flow.edges.filter((edge) => edge.from === nodeId);
}

function hops(
	flow: Graph,
	start: string,
	goal: (nodeId: string) => boolean,
	avoid: ReadonlySet<string> = new Set(),
): number | null {
	const depth = new Map([[start, 1]]);
	const queue = [start];
	while (queue.length > 0 && depth.size <= MAX_WALK) {
		const at = queue.shift() as string;
		const count = depth.get(at) ?? 1;
		if (goal(at)) return count;
		for (const edge of outOf(flow, at)) {
			if (depth.has(edge.to) || avoid.has(edge.to)) continue;
			depth.set(edge.to, count + 1);
			queue.push(edge.to);
		}
	}
	return null;
}

function branchFrom(
	nodeId: string,
	flow: Graph,
): { from: string; edges: Flow["edges"] } | null {
	let at = nodeId;
	const seen = new Set<string>();
	for (let walk = 0; walk < MAX_WALK && !seen.has(at); walk++) {
		seen.add(at);
		const out = outOf(flow, at);
		if (out.length === 0) return null;
		if (new Set(out.map((edge) => edge.to)).size > 1) {
			return { from: at, edges: out };
		}
		at = out[0]?.to ?? at;
	}
	return null;
}

function branchSteps(
	run: ForecastRun,
	nodeId: string,
	from: string,
): ForecastStep[] {
	const start = firstAt(run, nodeId);
	if (!start) return [];
	return run.steps.filter(
		(step) =>
			step.scope === null &&
			step.nodeId === from &&
			step.startedAt >= start.startedAt,
	);
}

function loopTimes(
	run: ForecastRun,
	passes: readonly ForecastStep[],
	outcome: string,
): number[] {
	const times: number[] = [];
	passes.forEach((pass, index) => {
		const next = passes[index + 1];
		if (pass.outcome !== outcome || pass.endedAt === null) return;
		if (!next || next.endedAt === null) return;
		times.push(spanMs(run, pass.endedAt, next.endedAt));
	});
	return times;
}

function routesOf(
	nodeId: string,
	done: readonly ForecastStep[],
	flow: Graph,
	runs: readonly ForecastRun[],
): ForecastRoute[] {
	const branch = branchFrom(nodeId, flow);
	if (!branch) return [];
	const visited = new Set(done.map((step) => step.nodeId));
	visited.delete(nodeId);
	const passesOf = runs.map((run) => branchSteps(run, nodeId, branch.from));
	const lastPasses = passesOf[0];
	return branch.edges.map((edge) => {
		const kind: RouteKind =
			visited.has(edge.to) || edge.to === nodeId ? "back" : "ahead";
		const first = (run: ForecastRun) =>
			passesOf[runs.indexOf(run)]?.[0]?.outcome === edge.outcome;
		const gateId = kind === "ahead" ? gateAhead(edge.to, flow, visited) : null;
		const lastTry = lastPasses
			? lastPasses.findIndex((pass) => pass.outcome === edge.outcome) + 1
			: null;
		return {
			outcome: edge.outcome,
			from: branch.from,
			to: edge.to,
			kind,
			ends: kind === "ahead" && gateId === null,
			gate:
				gateId === null
					? null
					: {
							nodeId: gateId,
							lastAsked: runs[0]
								? topSteps(runs[0]).some((step) => step.nodeId === gateId)
								: null,
						},
			steps:
				kind === "ahead"
					? hops(flow, edge.to, (at) => outOf(flow, at).length === 0, visited)
					: hops(flow, edge.to, (at) => at === branch.from),
			leftMs: kind === "ahead" ? rangeOf(leftOf(runs, nodeId, first)) : null,
			extraMs:
				kind === "back"
					? rangeOf(
							runs.flatMap((run, index) =>
								loopTimes(run, passesOf[index] ?? [], edge.outcome),
							),
						)
					: null,
			lastTimes: lastPasses
				? lastPasses.filter((pass) => pass.outcome === edge.outcome).length
				: null,
			lastTry: lastTry === 0 ? null : lastTry,
		};
	});
}

function gateAhead(
	start: string,
	flow: Graph,
	visited: ReadonlySet<string>,
): string | null {
	const queue = [start];
	const seen = new Set<string>();
	while (queue.length > 0 && seen.size < MAX_WALK) {
		const at = queue.shift() as string;
		if (seen.has(at) || visited.has(at)) continue;
		seen.add(at);
		const node = flow.nodes.find((one) => one.id === at);
		if (node?.type === "decision" && node.by === "person") return at;
		for (const edge of outOf(flow, at)) queue.push(edge.to);
	}
	return null;
}

function rangeOf(values: readonly number[]): TimeRange | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const middle = (sorted.length - 1) / 2;
	const low = sorted[Math.floor(middle)] ?? 0;
	const high = sorted[Math.ceil(middle)] ?? low;
	return {
		min: sorted[0] ?? 0,
		median: (low + high) / 2,
		max: sorted.at(-1) ?? 0,
		count: sorted.length,
	};
}
