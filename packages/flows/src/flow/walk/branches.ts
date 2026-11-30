import type { Flow, FlowEdge, Outcome } from "../schema";

export type Branch = {
	edge: FlowEdge;
	nodes: string[];
	joins: string[];
	loopsBack: boolean;
};

export type FanOut = {
	from: string;
	outcome: Outcome;
	edges: FlowEdge[];
	bounded: FlowEdge[];
	branches: Branch[];
	join: string | null;
};

export type BranchPlace = { fanOut: FanOut; branch: Branch };

export function isFanOut(edges: readonly Pick<FlowEdge, "max">[]): boolean {
	return edges.filter((edge) => edge.max === undefined).length >= 2;
}

export function fanOutsOf(flow: Pick<Flow, "nodes" | "edges">): FanOut[] {
	const byOutcome = new Map<string, FlowEdge[]>();
	const outgoing = new Map<string, FlowEdge[]>();
	for (const edge of flow.edges) {
		const key = `${edge.from}\u0000${edge.outcome}`;
		const group = byOutcome.get(key);
		if (group) group.push(edge);
		else byOutcome.set(key, [edge]);
		const next = outgoing.get(edge.from);
		if (next) next.push(edge);
		else outgoing.set(edge.from, [edge]);
	}
	const joins = new Set(
		flow.nodes.filter((node) => node.type === "join").map((node) => node.id),
	);
	const fanOuts: FanOut[] = [];
	for (const edges of byOutcome.values()) {
		if (!isFanOut(edges)) continue;
		const [first] = edges;
		if (!first) continue;
		const open = edges.filter((edge) => edge.max === undefined);
		const branches = open.map((edge) =>
			branchFrom(outgoing, edge, first.from, joins),
		);
		const reached = new Set(branches.flatMap((branch) => branch.joins));
		const [join] = reached;
		const same =
			reached.size === 1 &&
			branches.every((branch) => branch.joins.length === 1);
		fanOuts.push({
			from: first.from,
			outcome: first.outcome,
			edges: open,
			bounded: edges.filter((edge) => edge.max !== undefined),
			branches,
			join: same && join !== undefined ? join : null,
		});
	}
	return fanOuts;
}

export function branchPlaces(
	flow: Pick<Flow, "nodes" | "edges">,
): Map<string, BranchPlace> {
	const places = new Map<string, BranchPlace>();
	for (const fanOut of fanOutsOf(flow)) {
		for (const branch of fanOut.branches) {
			for (const id of branch.nodes) {
				if (!places.has(id)) places.set(id, { fanOut, branch });
			}
		}
	}
	return places;
}

function branchFrom(
	outgoing: ReadonlyMap<string, readonly FlowEdge[]>,
	edge: FlowEdge,
	source: string,
	joins: ReadonlySet<string>,
): Branch {
	const nodes: string[] = [];
	const reached: string[] = [];
	const seen = new Set<string>();
	let loopsBack = false;
	const queue = [edge.to];
	for (let head = 0; head < queue.length; head++) {
		const id = queue[head] as string;
		if (seen.has(id)) continue;
		seen.add(id);
		if (id === source) {
			loopsBack = true;
			continue;
		}
		if (joins.has(id)) {
			reached.push(id);
			continue;
		}
		nodes.push(id);
		for (const next of outgoing.get(id) ?? []) queue.push(next.to);
	}
	return { edge, nodes, joins: reached, loopsBack };
}
