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

export type ForecastRoute = {
	outcome: string;
	from: string;
	to: string;
	kind: RouteKind;
	asksYou: boolean;
	leftMs: TimeRange | null;
	extraMs: number | null;
	lastTimes: number | null;
};

export type RunForecast = {
	basis: ForecastBasis;
	runs: number;
	changedAt: number | null;
	nodeId: string | null;
	nodeStartedAt: number | null;
	stepsDone: number;
	stepsUsual: number | null;
	lastMs: number | null;
	usualMs: TimeRange | null;
	leftMs: TimeRange | null;
	routes: ForecastRoute[];
};

export function basisOf(runs: number): ForecastBasis {
	if (runs === 0) return "none";
	if (runs < RANGE_AT) return "last";
	if (runs < ONE_TIME_AT) return "range";
	return "usual";
}

export function runForecast(
	run: { steps: readonly ForecastStep[] },
	flow: Pick<Flow, "nodes" | "edges">,
	history: readonly ForecastRun[],
	revisionAt: number | null,
): RunForecast {
	const same = history.filter((past) => past.sameFlow);
	const used = same.length >= RANGE_AT ? same : history;
	const changedAt =
		used.length > same.length && revisionAt !== null ? revisionAt : null;
	const top = run.steps.filter((step) => step.scope === null);
	const current = top.at(-1) ?? null;
	const nodeId = current?.nodeId ?? null;
	const nodeStartedAt = current?.startedAt ?? null;
	const last = used[0];
	return {
		basis: basisOf(used.length),
		runs: used.length,
		changedAt,
		nodeId,
		nodeStartedAt,
		stepsDone: top.filter((step) => step.endedAt !== null).length,
		stepsUsual:
			used.length === 0
				? null
				: Math.round(
						rangeOf(
							used.map(
								(past) =>
									past.steps.filter((step) => step.scope === null).length,
							),
						)?.median ?? 0,
					),
		lastMs: last ? workMs(last, last.createdAt) : null,
		usualMs: rangeOf(used.map((past) => workMs(past, past.createdAt))),
		leftMs: nodeId === null ? null : rangeOf(leftOf(used, nodeId, () => true)),
		routes: nodeId === null ? [] : routesOf(nodeId, top, flow, used),
	};
}

function gateMs(steps: readonly ForecastStep[], from: number): number {
	let ms = 0;
	for (const step of steps) {
		if (!step.gate || step.endedAt === null || step.gate.openedAt < from) {
			continue;
		}
		ms += step.endedAt - step.gate.openedAt;
	}
	return ms;
}

function workMs(run: ForecastRun, from: number): number {
	return Math.max(0, run.endedAt - from - gateMs(run.steps, from));
}

function firstAt(run: ForecastRun, nodeId: string): ForecastStep | undefined {
	return run.steps.find(
		(step) => step.scope === null && step.nodeId === nodeId,
	);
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

function branchFrom(
	nodeId: string,
	edges: Flow["edges"],
): { from: string; edges: Flow["edges"] } | null {
	let at = nodeId;
	const seen = new Set<string>();
	for (let walk = 0; walk < MAX_WALK && !seen.has(at); walk++) {
		seen.add(at);
		const out = edges.filter((edge) => edge.from === at);
		if (out.length === 0) return null;
		if (new Set(out.map((edge) => edge.to)).size > 1) {
			return { from: at, edges: out };
		}
		at = out[0]?.to ?? at;
	}
	return null;
}

function outcomeAfter(
	run: ForecastRun,
	nodeId: string,
	from: string,
): (string | null)[] {
	const start = firstAt(run, nodeId);
	if (!start) return [];
	return run.steps
		.filter(
			(step) =>
				step.scope === null &&
				step.nodeId === from &&
				step.startedAt >= start.startedAt,
		)
		.map((step) => step.outcome);
}

function median(values: readonly number[]): number | null {
	return rangeOf(values)?.median ?? null;
}

function routesOf(
	nodeId: string,
	done: readonly ForecastStep[],
	flow: Pick<Flow, "nodes" | "edges">,
	runs: readonly ForecastRun[],
): ForecastRoute[] {
	const branch = branchFrom(nodeId, flow.edges);
	if (!branch) return [];
	const visited = new Set(done.map((step) => step.nodeId));
	visited.delete(nodeId);
	return branch.edges.map((edge) => {
		const kind: RouteKind =
			visited.has(edge.to) || edge.to === nodeId ? "back" : "ahead";
		const counts = runs.map(
			(run) =>
				outcomeAfter(run, nodeId, branch.from).filter(
					(outcome) => outcome === edge.outcome,
				).length,
		);
		const first = (run: ForecastRun) =>
			outcomeAfter(run, nodeId, branch.from)[0] === edge.outcome;
		const withIt = leftOf(
			runs,
			nodeId,
			(run) => counts[runs.indexOf(run)] !== 0,
		);
		const without = leftOf(
			runs,
			nodeId,
			(run) => counts[runs.indexOf(run)] === 0,
		);
		const withMedian = median(withIt);
		const withoutMedian = median(without);
		return {
			outcome: edge.outcome,
			from: branch.from,
			to: edge.to,
			kind,
			asksYou: kind === "ahead" && asksYou(edge.to, flow, visited),
			leftMs: kind === "ahead" ? rangeOf(leftOf(runs, nodeId, first)) : null,
			extraMs:
				kind === "back" && withMedian !== null && withoutMedian !== null
					? Math.max(0, withMedian - withoutMedian)
					: null,
			lastTimes: runs.length > 0 ? (counts[0] ?? 0) : null,
		};
	});
}

function asksYou(
	start: string,
	flow: Pick<Flow, "nodes" | "edges">,
	visited: ReadonlySet<string>,
): boolean {
	const queue = [start];
	const seen = new Set<string>();
	while (queue.length > 0 && seen.size < MAX_WALK) {
		const at = queue.shift() as string;
		if (seen.has(at) || visited.has(at)) continue;
		seen.add(at);
		const node = flow.nodes.find((one) => one.id === at);
		if (node?.type === "decision" && node.by === "person") return true;
		for (const edge of flow.edges) if (edge.from === at) queue.push(edge.to);
	}
	return false;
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
