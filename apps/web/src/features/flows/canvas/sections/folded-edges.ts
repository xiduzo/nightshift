import { type Flow, type FlowEdge, nodeOutcomes } from "@nightshift/flows";
import type { EndOf } from "../edges";
import { type EdgeGroup, pairKey } from "../edges";
import { sectionNodeId } from "./section-ids";

export function foldedMembers(
	flow: Pick<Flow, "sections">,
	folded: ReadonlySet<string>,
): Map<string, string> {
	const boxOf = new Map<string, string>();
	for (const section of flow.sections ?? []) {
		if (!folded.has(section.id)) continue;
		for (const node of section.nodes) {
			if (!boxOf.has(node)) boxOf.set(node, sectionNodeId(section.id));
		}
	}
	return boxOf;
}

export function sectionEnds(
	flow: Pick<Flow, "sections">,
	folded: ReadonlySet<string>,
): EndOf {
	const boxOf = foldedMembers(flow, folded);
	return (nodeId) => boxOf.get(nodeId) ?? nodeId;
}

export function foldEdgeGroups(
	flow: Pick<Flow, "nodes" | "sections">,
	groups: readonly EdgeGroup[],
	folded: ReadonlySet<string>,
): readonly EdgeGroup[] {
	const boxOf = foldedMembers(flow, folded);
	if (boxOf.size === 0) return groups;
	const end = (node: string) => boxOf.get(node) ?? node;
	const pairOf = new Map<string, EdgeGroup>();
	for (const group of groups) {
		for (const edge of group.edges) pairOf.set(edge.id, group);
	}

	const pairs = new Map<
		string,
		{ from: string; to: string; edges: FlowEdge[] }
	>();
	for (const group of groups) {
		for (const edge of group.edges) {
			const from = end(edge.from);
			const to = end(edge.to);
			if (from === to && boxOf.has(edge.from)) continue;
			const key = pairKey(from, to);
			const pair = pairs.get(key);
			if (pair) pair.edges.push(edge);
			else pairs.set(key, { from, to, edges: [edge] });
		}
	}

	const index = new Map(flow.nodes.map((node, at) => [node.id, at]));
	const rank = new Map<string, number>();
	const order = (edge: FlowEdge) => {
		const key = `${edge.from}\u0000${edge.outcome}`;
		const known = rank.get(key);
		if (known !== undefined) return known;
		const node = flow.nodes[index.get(edge.from) ?? -1];
		const outcomes = node ? nodeOutcomes(node) : [];
		const at = outcomes.indexOf(edge.outcome);
		const value =
			(index.get(edge.from) ?? flow.nodes.length) * 1000 +
			(at === -1 ? 999 : at);
		rank.set(key, value);
		return value;
	};

	return [...pairs.entries()].map(([key, { from, to, edges }]) => {
		const sorted = [...edges].sort((a, b) => order(a) - order(b));
		const first = sorted[0] as FlowEdge;
		const routedAs = pairOf.get(first.id);
		return {
			id: first.id,
			key,
			from,
			to,
			edges: sorted,
			...(routedAs && routedAs.key !== key && { routedAs }),
		};
	});
}
