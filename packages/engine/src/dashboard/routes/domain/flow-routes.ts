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

export type RouteRun = {
	createdAt: number;
	endedAt: number | null;
	status: string;
	costUsd: number;
	traversals: Readonly<Record<string, number>>;
	steps: readonly RouteStep[];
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
	const lengths: number[] = [];
	let costUsd = 0;
	for (const run of runs) {
		costUsd += run.costUsd;
		const hour = hourOf(run.createdAt);
		startsByHour[hour] = (startsByHour[hour] ?? 0) + 1;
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
	};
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
