import type { Flow } from "@nightshift/flows";
import { moveNodes, nodesWithin, removeNode } from "@nightshift/flows";
import { moveSection, sectionDragDelta } from "../../canvas";

export type NodeMoves = {
	sectionMoves: ReadonlyMap<string, { x: number; y: number }>;
	moves: readonly { id: string; position: { x: number; y: number } }[];
	removed: readonly string[];
};

export function withNodeChanges(
	current: Flow,
	{ sectionMoves, moves, removed }: NodeMoves,
): Flow {
	let next = current;
	const carried = new Set<string>();
	for (const [sectionId, to] of sectionMoves) {
		const found = next.sections?.find((s) => s.id === sectionId);
		if (!found) continue;
		const section = { ...found, nodes: nodesWithin(next, found) };
		const delta = sectionDragDelta(next, section, to);
		if (delta) next = moveSection(next, section, delta);
		for (const id of section.nodes) carried.add(id);
	}
	if (moves.length > 0) {
		const positions = new Map<string, { x: number; y: number }>();
		for (const { id, position } of moves) {
			if (!carried.has(id)) positions.set(id, position);
		}
		next = moveNodes(next, positions);
	}
	for (const id of removed) next = removeNode(next, id);
	return next;
}
