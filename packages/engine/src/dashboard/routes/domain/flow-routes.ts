import { hourOf } from "@nightshift/time";

export const ROUTE_RUNS = 230;

export type RouteStep = {
	id: string;
	nodeId: string;
	startedAt: number;
	endedAt: number | null;
	outcome: string | null;
	costUsd: number;
	gate: { openedAt: number } | null;
	scope: { parentStepId: string } | null;
};

export type RunPath<Metrics> = {
	status: string;
	endedAt: number | null;
	lastActivityAt: number;
	costUsd: number;
	cleaner: boolean | null;
	metrics: Metrics;
	flowRevision: string | null;
	endNodes: readonly string[];
	traversals: Readonly<Record<string, number>>;
	steps: readonly RouteStep[];
};

export type RouteRun = {
	id: string;
	createdAt: number;
	endedAt: number | null;
	status: string;
	costUsd: number;
	traversals: Readonly<Record<string, number>>;
	steps: readonly RouteStep[];
	cleaner: boolean | null;
	wh: number | null;
};

export type StationFacts = {
	visits: number;
	runs: number;
	costUsd: number;
	ms: number[];
	outcomes: Record<string, number>;
};

export type RunEnd = {
	nodeId: string | null;
	status: string;
	count: number;
};

export type RunStop = {
	nodeId: string;
	count: number;
	lastRunId: string;
	lastAt: number;
};

export type CleanerRuns = { in: number; of: number };

export type FlowRoutes = {
	runs: number;
	from: number | null;
	to: number | null;
	edges: Record<string, number>;
	stations: Record<string, StationFacts>;
	averageMs: number | null;
	longestMs: number | null;
	costUsd: number;
	ends: RunEnd[];
	startsByHour: number[];
	cleanerByHour: number[];
	cleaner: CleanerRuns | null;
	energyWh: number | null;
	stops: RunStop[];
	failedUsd: number;
};

export function flowRoutes(
	runs: readonly RouteRun[],
	endNodes: ReadonlySet<string>,
	hourOf: (at: number) => number,
): FlowRoutes {
	const edges: Record<string, number> = {};
	const stations: Record<string, StationFacts> = {};
	const ends = new Map<string, RunEnd>();
	const startsByHour = Array.from({ length: 24 }, () => 0);
	const cleanerByHour = Array.from({ length: 24 }, () => 0);
	const stops = new Map<string, RunStop>();
	const lengths: number[] = [];
	let costUsd = 0;
	let failedUsd = 0;
	for (const run of runs) {
		costUsd += run.costUsd;
		const hour = hourOf(run.createdAt);
		startsByHour[hour] = (startsByHour[hour] ?? 0) + 1;
		if (run.cleaner) cleanerByHour[hour] = (cleanerByHour[hour] ?? 0) + 1;
		if (run.status === "failed") {
			failedUsd += run.costUsd;
			countStop(stops, run);
		}
		if (run.endedAt !== null) lengths.push(run.endedAt - run.createdAt);
		for (const [edgeId, times] of Object.entries(run.traversals))
			edges[edgeId] = (edges[edgeId] ?? 0) + times;
		const seen = new Set<string>();
		const inner = innerCosts(run);
		for (const step of topSteps(run)) {
			const facts = stations[step.nodeId] ?? {
				visits: 0,
				runs: 0,
				costUsd: 0,
				ms: [],
				outcomes: {},
			};
			stations[step.nodeId] = facts;
			facts.visits += 1;
			facts.costUsd += step.costUsd + (inner.get(step.id) ?? 0);
			if (!seen.has(step.nodeId)) {
				seen.add(step.nodeId);
				facts.runs += 1;
			}
			if (step.endedAt !== null) facts.ms.push(step.endedAt - step.startedAt);
			if (step.outcome !== null)
				facts.outcomes[step.outcome] = (facts.outcomes[step.outcome] ?? 0) + 1;
		}
		const end = endOf(run, endNodes);
		const key = `${end.nodeId ?? ""}:${end.status}`;
		const known = ends.get(key);
		if (known) known.count += 1;
		else ends.set(key, { ...end, count: 1 });
	}
	return {
		runs: runs.length,
		from: runs.length ? Math.min(...runs.map((run) => run.createdAt)) : null,
		to: runs.length ? Math.max(...runs.map((run) => run.createdAt)) : null,
		edges,
		stations,
		averageMs: lengths.length
			? Math.round(lengths.reduce((sum, ms) => sum + ms, 0) / lengths.length)
			: null,
		longestMs: lengths.length ? Math.max(...lengths) : null,
		costUsd,
		ends: [...ends.values()].sort((a, b) => b.count - a.count),
		startsByHour,
		cleanerByHour,
		cleaner: cleanerOf(runs),
		energyWh: middle(runs.flatMap((run) => (run.wh === null ? [] : [run.wh]))),
		stops: [...stops.values()].sort((a, b) => b.count - a.count),
		failedUsd,
	};
}

function countStop(stops: Map<string, RunStop>, run: RouteRun): void {
	const last = topSteps(run).at(-1);
	if (!last) return;
	const known = stops.get(last.nodeId);
	if (!known) {
		stops.set(last.nodeId, {
			nodeId: last.nodeId,
			count: 1,
			lastRunId: run.id,
			lastAt: run.createdAt,
		});
		return;
	}
	known.count += 1;
	if (run.createdAt > known.lastAt) {
		known.lastRunId = run.id;
		known.lastAt = run.createdAt;
	}
}

function cleanerOf(runs: readonly RouteRun[]): CleanerRuns | null {
	const known = runs.filter((run) => run.cleaner !== null);
	if (known.length === 0) return null;
	return {
		in: known.filter((run) => run.cleaner).length,
		of: known.length,
	};
}

function middle(values: readonly number[]): number | null {
	if (values.length === 0) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2
		? (sorted[mid] as number)
		: ((sorted[mid - 1] as number) + (sorted[mid] as number)) / 2;
}

function endOf(
	run: RouteRun,
	endNodes: ReadonlySet<string>,
): Omit<RunEnd, "count"> {
	const last = topSteps(run).at(-1);
	const nodeId =
		run.status === "finished" && last && endNodes.has(last.nodeId)
			? last.nodeId
			: null;
	return { nodeId, status: run.status };
}

function innerCosts(run: RouteRun): Map<string, number> {
	const parents = new Map(
		run.steps.map((step) => [step.id, step.scope?.parentStepId ?? null]),
	);
	const topOf = (id: string): string => {
		let at = id;
		for (let hops = 0; hops < run.steps.length; hops++) {
			const parent = parents.get(at);
			if (!parent) return at;
			at = parent;
		}
		return at;
	};
	const costs = new Map<string, number>();
	for (const step of run.steps) {
		if (step.scope === null) continue;
		const top = topOf(step.id);
		costs.set(top, (costs.get(top) ?? 0) + step.costUsd);
	}
	return costs;
}

function topSteps(run: RouteRun): RouteStep[] {
	return run.steps.filter((step) => step.scope === null);
}

export function hourIn(timeZone: string): (at: number) => number {
	return (at) => hourOf(at, timeZone);
}
