import type { Direction, ElkLayout } from "./elk-graph";
import { candidateOptions, elkGraph } from "./elk-graph";
import type { Box, LayoutGraph, Size } from "./layout-graph";
import type { Laid } from "./read-layout";
import { readLayout } from "./read-layout";

const GAIN = 1.1;
const WRAPPED_MAX_NODES = 60;

export function fitZoom(boxes: Map<string, Box>, viewport: Size): number {
	const all = [...boxes.values()];
	const width =
		Math.max(...all.map((box) => box.x + box.width)) -
		Math.min(...all.map((box) => box.x));
	const height =
		Math.max(...all.map((box) => box.y + box.height)) -
		Math.min(...all.map((box) => box.y));
	return Math.min(1, viewport.width / width, viewport.height / height);
}

function candidateDirections(
	graph: LayoutGraph,
	viewport: Size | undefined,
): Direction[] {
	if (!viewport) return ["right"];
	if (graph.nodes.length > WRAPPED_MAX_NODES) return ["right", "down"];
	return ["right", "wrapped", "down"];
}

export async function layoutBest(
	layout: ElkLayout,
	graph: LayoutGraph,
	viewport?: Size,
): Promise<Laid & { direction: Direction }> {
	const directions = candidateDirections(graph, viewport);
	let best: (Laid & { direction: Direction; zoom: number }) | undefined;
	for (const direction of directions) {
		const laid = readLayout(
			await layout(elkGraph(graph, candidateOptions(direction, viewport))),
			graph,
		);
		const zoom = viewport ? fitZoom(laid.boxes, viewport) : 1;
		if (!best || zoom > best.zoom * GAIN) best = { ...laid, direction, zoom };
	}
	const { zoom: _, ...laid } = best as NonNullable<typeof best>;
	return laid;
}
