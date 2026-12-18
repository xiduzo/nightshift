import type { Flow } from "@nightshift/flows";

export function otherSteps(base: Flow, after: Flow, nodeId: string): number {
	const before = new Map(
		base.nodes.map((node) => [node.id, JSON.stringify(node)]),
	);
	return after.nodes.filter(
		(node) =>
			node.id !== nodeId && before.get(node.id) !== JSON.stringify(node),
	).length;
}
