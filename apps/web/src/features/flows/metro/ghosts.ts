import {
	addNode,
	type Flow,
	type FlowNode,
	standInOutcomes,
} from "@nightshift/flows";
import { distanceToSegment, lengthOf } from "./geometry";
import { type Ghost, METRO, type Point } from "./metro-model";
import {
	FLUSH,
	nearMisses,
	type Overhang,
	routeForward,
	type Stop,
} from "./routes";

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

const ROOM_END = 40;

const { col, row } = METRO;

const SPOTS: readonly { x: number; y: number; lean: number }[] = [
	...[100, 130, 165, 195, 260].map((y) => ({ x: 0, y, lean: 0 })),
	...[65, 100, 130, 165, 195].map((a) => ({ x: a, y: a, lean: 0 })),
	...[65, 100, 130].map((a) => ({ x: a, y: -a, lean: 16 })),
	...[130, 190, 250].map((x) => ({ x, y: 0, lean: 16 })),
	...[
		[col / 2, row * 1.5],
		[col, row],
		[col, row * 1.5],
		[col, row * 2],
		[col * 1.5, row / 2],
		[col * 1.5, row * 1.5],
		[col / 2, row * 2.5],
		[col * 1.5, row * 2.5],
	].map(([x, y]) => ({ x: x as number, y: y as number, lean: 24 })),
	...[
		[-col / 2, row * 1.5],
		[-col / 2, row * 2.5],
	].map(([x, y]) => ({ x: x as number, y: y as number, lean: 32 })),
];

export function placeGhost(
	from: Point,
	side: Overhang,
	stops: readonly Stop[],
	routed: readonly (readonly Point[])[],
	room: number,
): { at: Point; points: Point[] } {
	let best: { at: Point; points: Point[] } | null = null;
	let bestCost = Number.POSITIVE_INFINITY;
	for (const spot of SPOTS) {
		const at = { x: from.x + spot.x, y: from.y + spot.y };
		if (at.y < 0) continue;
		const gap = (stop: Point) => Math.hypot(stop.x - at.x, stop.y - at.y);
		if (stops.some((stop) => gap(stop) < row / 2)) continue;
		const crowded =
			stops.some((stop) => gap(stop) < 50) ||
			routed.some((points) =>
				points.some((b, i) => {
					const a = points[i - 1];
					return a !== undefined && distanceToSegment(at, a, b) < 24;
				}),
			);
		const route = routeForward(from, at, stops, routed, {
			from: side,
			to: FLUSH,
		});
		const straight = Math.max(
			0,
			...route.points.slice(1).map((b, i) => {
				const a = route.points[i] as Point;
				return Math.hypot(b.x - a.x, b.y - a.y);
			}),
		);
		const cost =
			(crowded ? 1000 : 0) +
			(straight < room + 2 * ROOM_END ? 600 : 0) +
			3 * route.cost +
			600 * nearMisses(route.points, routed) +
			spot.lean +
			0.4 * lengthOf(route.points);
		if (cost < bestCost) {
			best = { at, points: route.points };
			bestCost = cost;
		}
	}
	return best ?? { at: { x: from.x, y: from.y + row }, points: [] };
}
