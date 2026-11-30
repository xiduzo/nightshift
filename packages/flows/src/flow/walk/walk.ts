import type { Flow, FlowEdge, Outcome } from "../schema";
import { isFanOut } from "./branches";

export type NextEdgeInput = {
	flow: Flow;
	from: string;
	outcome: Outcome;
	traversals: Readonly<Record<string, number>>;
};

export type NextEdge =
	| { kind: "edge"; edge: FlowEdge }
	| { kind: "fan-out"; edges: FlowEdge[] }
	| { kind: "end" }
	| { kind: "exhausted"; edges: FlowEdge[] };

export function nextEdge(input: NextEdgeInput): NextEdge {
	const { flow, from, outcome, traversals } = input;
	const edges = flow.edges.filter(
		(edge) => edge.from === from && edge.outcome === outcome,
	);
	if (edges.length === 0) return { kind: "end" };
	if (isFanOut(edges)) {
		return {
			kind: "fan-out",
			edges: edges.filter((edge) => edge.max === undefined),
		};
	}
	const edge = edges.find(
		(candidate) =>
			candidate.max === undefined ||
			(traversals[candidate.id] ?? 0) < candidate.max,
	);
	return edge ? { kind: "edge", edge } : { kind: "exhausted", edges };
}
