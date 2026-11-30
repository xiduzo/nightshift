import {
	type Flow,
	type FlowEdge,
	nodeOutcomes,
	type OutcomeColor,
	outcomeColor,
} from "@nightshift/flows";
import { outcomeLabel } from "../outcomes";

export type EdgeGroup = {
	id: string;
	key: string;
	from: string;
	to: string;
	edges: FlowEdge[];
	routedAs?: EdgeGroup;
};

export function pairKey(from: string, to: string): string {
	return `${from}->${to}`;
}

export function exitHandleId(from: string, outcome: string): string {
	return `${from}:${outcome}`;
}

export function groupEdges(flow: Pick<Flow, "nodes" | "edges">): EdgeGroup[] {
	const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
	const groups = new Map<string, FlowEdge[]>();
	for (const edge of flow.edges) {
		if (!nodes.has(edge.from) || !nodes.has(edge.to)) continue;
		const key = pairKey(edge.from, edge.to);
		const group = groups.get(key);
		if (group) group.push(edge);
		else groups.set(key, [edge]);
	}
	return [...groups.entries()].map(([key, edges]) => {
		const source = nodes.get(edges[0]?.from ?? "");
		const rank = source ? nodeOutcomes(source) : [];
		const at = (edge: FlowEdge) => {
			const index = rank.indexOf(edge.outcome);
			return index === -1 ? rank.length : index;
		};
		const sorted = [...edges].sort((a, b) => at(a) - at(b));
		const first = sorted[0] as FlowEdge;
		return { id: first.id, key, from: first.from, to: first.to, edges: sorted };
	});
}

export type EdgeSegment = {
	id: string;
	outcome: string;
	from?: string;
	handle?: string;
	color?: OutcomeColor;
	max?: number;
	parallel?: boolean;
	onNode: boolean;
	hasError?: boolean;
	traversals?: number;
	change?: "added" | "removed";
};

export function segmentText(segment: EdgeSegment): string {
	const outcome = outcomeLabel(segment.outcome);
	const named = segment.from ? `${segment.from}.${outcome}` : outcome;
	const label = segment.parallel ? `${named}, at once` : named;
	const { max, traversals } = segment;
	if (traversals === undefined) return max ? `${label} ×${max}` : label;
	if (traversals > 0)
		return `${label} taken ${traversals}${max ? `/${max}` : ""}`;
	return max ? `${label} max ${max}` : label;
}

export const SEGMENT_SEPARATOR = " · ";

export function labelText(segments: readonly EdgeSegment[]): string {
	return segments.map(segmentText).join(SEGMENT_SEPARATOR);
}

export function segmentAtRest(segment: EdgeSegment): boolean {
	return (
		segment.max !== undefined ||
		Boolean(segment.parallel) ||
		!segment.onNode ||
		Boolean(segment.hasError) ||
		(segment.traversals ?? 0) > 0
	);
}

export function labelAtRest(segments: readonly EdgeSegment[]): boolean {
	return segments.some(segmentAtRest);
}

export type SegmentIndex = {
	nodes: Map<string, Flow["nodes"][number]>;
	open: Map<string, number>;
};

export function segmentIndex(
	flow: Pick<Flow, "nodes" | "edges">,
): SegmentIndex {
	const nodes = new Map(flow.nodes.map((node) => [node.id, node]));
	const open = new Map<string, number>();
	for (const edge of flow.edges) {
		if (edge.max !== undefined) continue;
		const key = `${edge.from}\u0000${edge.outcome}`;
		open.set(key, (open.get(key) ?? 0) + 1);
	}
	return { nodes, open };
}

export function groupSegments(
	flow: Pick<Flow, "nodes" | "edges">,
	group: EdgeGroup,
	index: SegmentIndex = segmentIndex(flow),
): EdgeSegment[] {
	return group.edges.map((edge) => {
		const source = index.nodes.get(edge.from);
		const boxed = edge.from !== group.from;
		const parallel =
			edge.max === undefined &&
			(index.open.get(`${edge.from}\u0000${edge.outcome}`) ?? 0) > 1;
		return {
			id: edge.id,
			outcome: edge.outcome,
			...(boxed && {
				from: edge.from,
				handle: exitHandleId(edge.from, edge.outcome),
			}),
			color: source ? outcomeColor(source, edge.outcome) : undefined,
			max: edge.max,
			...(parallel && { parallel }),
			onNode:
				boxed ||
				(source !== undefined && nodeOutcomes(source).includes(edge.outcome)),
		};
	});
}
