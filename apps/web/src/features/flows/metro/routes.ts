import { distanceToSegment, forwardRoutes } from "./geometry";
import { METRO, type Point } from "./metro-model";

export type Stop = Point & { near: number };

export function routeForward(
	from: Point,
	to: Point,
	stations: readonly Stop[],
	routed: readonly (readonly Point[])[],
): { points: Point[]; cost: number } {
	const others = stations.filter(
		(p) =>
			!(p.x === from.x && p.y === from.y) && !(p.x === to.x && p.y === to.y),
	);
	const routes = forwardRoutes(from, to);
	let best = routes[0] as Point[];
	let bestCost = Number.POSITIVE_INFINITY;
	routes.forEach((route, rank) => {
		const cost =
			1000 * others.filter((p) => nearRoute(p, route)).length +
			10 * shortEnds(route) +
			40 * crossings(route, routed) +
			rank;
		if (cost < bestCost) {
			best = route;
			bestCost = cost;
		}
	});
	return { points: best, cost: bestCost };
}

function nearRoute(point: Stop, route: readonly Point[]): boolean {
	for (let i = 1; i < route.length; i++)
		if (
			distanceToSegment(point, route[i - 1] as Point, route[i] as Point) <
			point.near
		)
			return true;
	return false;
}

function shortEnds(route: readonly Point[]): number {
	if (route.length < 3) return 0;
	const length = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
	const first = length(route[0] as Point, route[1] as Point);
	const last = length(route.at(-2) as Point, route.at(-1) as Point);
	return (
		Number(first < METRO.stub - 1 && !diagonal(route[0], route[1])) +
		Number(last < METRO.stub - 1 && !diagonal(route.at(-2), route.at(-1)))
	);
}

function diagonal(a: Point | undefined, b: Point | undefined): boolean {
	return a !== undefined && b !== undefined && a.x !== b.x && a.y !== b.y;
}

function crossings(
	route: readonly Point[],
	routed: readonly (readonly Point[])[],
): number {
	let count = 0;
	for (let i = 1; i < route.length; i++)
		for (const other of routed)
			for (let j = 1; j < other.length; j++)
				if (
					cross(
						route[i - 1] as Point,
						route[i] as Point,
						other[j - 1] as Point,
						other[j] as Point,
					)
				)
					count++;
	return count;
}

function cross(a: Point, b: Point, c: Point, d: Point): boolean {
	const side = (p: Point, q: Point, r: Point) =>
		Math.sign((q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x));
	return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
}
