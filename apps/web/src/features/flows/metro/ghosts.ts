import {
	addNode,
	type Flow,
	type FlowNode,
	standInOutcomes,
} from "@nightshift/flows";
import { apart, distanceToSegment, lengthOf } from "./geometry";
import { type Box, type Ghost, METRO, type Point } from "./metro-model";
import {
	FLUSH,
	nearMisses,
	type Overhang,
	routeForward,
	type Stop,
	type Track,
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

const REACH = 300;

const AROUND: Box = {
	x0: Math.min(...SPOTS.map((spot) => spot.x), 0) - REACH,
	y0: Math.min(...SPOTS.map((spot) => spot.y), 0) - REACH,
	x1: Math.max(...SPOTS.map((spot) => spot.x), 0) + REACH,
	y1: Math.max(...SPOTS.map((spot) => spot.y), 0) + REACH,
};

export function nearGhost(
	from: Point,
	stops: readonly Stop[],
	routed: readonly Track[],
): { stops: Stop[]; routed: Track[] } {
	const x0 = from.x + AROUND.x0;
	const y0 = from.y + AROUND.y0;
	const x1 = from.x + AROUND.x1;
	const y1 = from.y + AROUND.y1;
	return {
		stops: stops.filter(
			(stop) => stop.x >= x0 && stop.x <= x1 && stop.y >= y0 && stop.y <= y1,
		),
		routed: routed.filter(
			({ box }) => box.x1 >= x0 && box.x0 <= x1 && box.y1 >= y0 && box.y0 <= y1,
		),
	};
}

type Spot = { at: Point; points: Point[] };

export function placeGhost(
	from: Point,
	side: Overhang,
	stops: readonly Stop[],
	routed: readonly Track[],
	room: number,
): Spot {
	let best: Spot | null = null;
	let bestCost = Number.POSITIVE_INFINITY;
	for (const spot of SPOTS) {
		const at = { x: from.x + spot.x, y: from.y + spot.y };
		if (at.y < 0) continue;
		const gap = (stop: Point) => Math.hypot(stop.x - at.x, stop.y - at.y);
		const direct = Math.hypot(spot.x, spot.y);
		if (stops.some((stop) => gap(stop) < row / 2)) continue;
		const crowded =
			stops.some((stop) => gap(stop) < 50) ||
			routed.some(
				({ points, box }) =>
					!apart(box, { x0: at.x, y0: at.y, x1: at.x, y1: at.y }, 24) &&
					points.some((b, i) => {
						const a = points[i - 1];
						return a !== undefined && distanceToSegment(at, a, b) < 24;
					}),
			);
		const least = (crowded ? 1000 : 0) + spot.lean + 0.4 * direct - 1;
		if (least >= bestCost) continue;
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
		const costWith = (misses: number) =>
			(crowded ? 1000 : 0) +
			(straight < room + 2 * ROOM_END ? 600 : 0) +
			3 * route.cost +
			600 * misses +
			spot.lean +
			0.4 * lengthOf(route.points);
		if (costWith(0) >= bestCost) continue;
		const cost = costWith(nearMisses(route.points, routed));
		if (cost < bestCost) {
			best = { at, points: route.points };
			bestCost = cost;
		}
	}
	return best ?? { at: { x: from.x, y: from.y + row }, points: [] };
}
