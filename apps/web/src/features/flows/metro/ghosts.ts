import {
	addNode,
	type Flow,
	type FlowNode,
	standInOutcomes,
} from "@nightshift/flows";
import type { Ghost } from "./metro-model";

export function withGhosts(flow: Flow): {
	flow: Flow;
	ghosts: Map<string, Ghost>;
} {
	const ghosts = new Map<string, Ghost>();
	const nodes: FlowNode[] = [];
	const edges = [...flow.edges];
	for (const node of flow.nodes) {
		const used = new Set(
			flow.edges.filter((edge) => edge.from === node.id).map((e) => e.outcome),
		);
		for (const outcome of new Set(standInOutcomes(node))) {
			if (used.has(outcome)) continue;
			const id = `ghost:${node.id}:${outcome}`;
			const made = addNode(flow, "end", node.position);
			const stand = made.flow.nodes.find((each) => each.id === made.id);
			if (!stand) continue;
			nodes.push({ ...stand, id });
			edges.push({ id: `${id}:line`, from: node.id, outcome, to: id });
			ghosts.set(id, { from: node.id, outcome });
		}
	}
	return { flow: { ...flow, nodes: [...flow.nodes, ...nodes], edges }, ghosts };
}
