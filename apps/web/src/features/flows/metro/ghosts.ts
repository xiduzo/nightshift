import {
	addNode,
	type Flow,
	type FlowNode,
	standInOutcomes,
} from "@nightshift/flows";
import { distanceToSegment, lengthOf } from "./geometry";
import { type Ghost, METRO, type Point } from "./metro-model";
import { routeForward, type Stop } from "./routes";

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

const SPOTS: readonly [number, number][] = [
	[0, 1],
	[0.5, 0.5],
	[1, 0],
	[0.5, -0.5],
	[1, 1],
	[0, 2],
	[0.5, 1.5],
	[-0.5, 1.5],
	[1, 2],
	[1.5, 0.5],
	[1.5, 1.5],
	[0.5, 2.5],
	[-0.5, 2.5],
	[1.5, 2.5],
];

export function placeGhost(
	from: Point,
	stops: readonly Stop[],
	routed: readonly (readonly Point[])[],
): { at: Point; points: Point[] } {
	let best: { at: Point; points: Point[] } | null = null;
	let bestCost = Number.POSITIVE_INFINITY;
	SPOTS.forEach(([dc, dr], rank) => {
		const at = { x: from.x + dc * METRO.col, y: from.y + dr * METRO.row };
		if (at.y < 0 || (dr < 0 && from.y + dr * METRO.row <= 0)) return;
		const gap = (stop: Point) => Math.hypot(stop.x - at.x, stop.y - at.y);
		if (stops.some((stop) => gap(stop) < METRO.row / 2)) return;
		const crowded =
			stops.some((stop) => gap(stop) < 50) ||
			routed.some((points) =>
				points.some((b, i) => {
					const a = points[i - 1];
					return a !== undefined && distanceToSegment(at, a, b) < 24;
				}),
			);
		const route = routeForward(from, at, stops, routed);
		const cost =
			(crowded ? 1000 : 0) +
			3 * route.cost +
			8 * rank +
			0.4 * lengthOf(route.points);
		if (cost < bestCost) {
			best = { at, points: route.points };
			bestCost = cost;
		}
	});
	return best ?? { at: { x: from.x, y: from.y + METRO.row }, points: [] };
}
