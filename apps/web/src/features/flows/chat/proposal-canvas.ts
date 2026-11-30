import {
	diffFlows,
	type Flow,
	type FlowDiffSummary,
	flowDiffSummary,
} from "@nightshift/flows";

export type NodeChangeMark = "added" | "removed" | "changed";
export type EdgeChangeMark = "added" | "removed";

export type ProposalCanvas = {
	flow: Flow;
	proposed: Flow;
	nodes: ReadonlyMap<string, NodeChangeMark>;
	edges: ReadonlyMap<string, EdgeChangeMark>;
	summary: FlowDiffSummary;
};

export function proposalCanvas(draft: Flow, proposed: Flow): ProposalCanvas {
	const diff = diffFlows(draft, proposed);
	const nodes = new Map<string, NodeChangeMark>();
	for (const node of diff.nodes.added) nodes.set(node.id, "added");
	for (const change of diff.nodes.changed) nodes.set(change.id, "changed");
	for (const node of diff.nodes.removed) nodes.set(node.id, "removed");
	const edges = new Map<string, EdgeChangeMark>();
	for (const edge of diff.edges.added) edges.set(edge.id, "added");
	for (const edge of diff.edges.removed) edges.set(edge.id, "removed");
	return {
		flow: {
			...proposed,
			nodes: [...proposed.nodes, ...diff.nodes.removed],
			edges: [...proposed.edges, ...diff.edges.removed],
		},
		proposed,
		nodes,
		edges,
		summary: flowDiffSummary(diff),
	};
}

export function summaryLabels(summary: FlowDiffSummary): string[] {
	const labels: string[] = [];
	const count = (n: number, one: string, many: string) => {
		if (n > 0) labels.push(`${n} ${n === 1 ? one : many}`);
	};
	count(summary.added, "new node", "new nodes");
	count(summary.removed, "removed node", "removed nodes");
	count(summary.changed, "changed node", "changed nodes");
	count(summary.edges, "edge change", "edge changes");
	count(summary.other, "other change", "other changes");
	return labels;
}
