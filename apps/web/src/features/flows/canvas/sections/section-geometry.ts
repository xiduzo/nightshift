import { type Flow, type FlowSection, moveNodes } from "@nightshift/flows";
import type { Point } from "../edges";
import type { Measured } from "../nodes";

const FALLBACK_SIZE = { width: 256, height: 160 };

export type Rect = Point & { width: number; height: number };

export function membersBounds(
	flow: Pick<Flow, "nodes">,
	nodeIds: readonly string[],
	sizes: Measured = {},
): Rect | null {
	const members = new Set(nodeIds);
	let left = Number.POSITIVE_INFINITY;
	let top = Number.POSITIVE_INFINITY;
	let right = Number.NEGATIVE_INFINITY;
	let bottom = Number.NEGATIVE_INFINITY;
	for (const node of flow.nodes) {
		if (!members.has(node.id)) continue;
		const size = sizes[node.id] ?? FALLBACK_SIZE;
		left = Math.min(left, node.position.x);
		top = Math.min(top, node.position.y);
		right = Math.max(right, node.position.x + size.width);
		bottom = Math.max(bottom, node.position.y + size.height);
	}
	if (left === Number.POSITIVE_INFINITY) return null;
	return { x: left, y: top, width: right - left, height: bottom - top };
}

export function boxPosition(
	flow: Pick<Flow, "nodes">,
	section: FlowSection,
): Point | null {
	const bounds = membersBounds(flow, section.nodes);
	return bounds ? { x: bounds.x, y: bounds.y } : null;
}

export function sectionDragDelta(
	flow: Pick<Flow, "nodes">,
	section: FlowSection,
	to: Point,
): Point | null {
	const from = boxPosition(flow, section);
	return from ? { x: to.x - from.x, y: to.y - from.y } : null;
}

export function moveSection(
	flow: Flow,
	section: FlowSection,
	delta: Point,
): Flow {
	if (delta.x === 0 && delta.y === 0) return flow;
	const members = new Set(section.nodes);
	const positions = new Map<string, { x: number; y: number }>();
	for (const node of flow.nodes) {
		if (!members.has(node.id)) continue;
		positions.set(node.id, {
			x: node.position.x + delta.x,
			y: node.position.y + delta.y,
		});
	}
	return moveNodes(flow, positions);
}
