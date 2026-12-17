import { distanceToSegment, forwardRoutes, simplify } from "./geometry";
import { METRO, type Point } from "./metro-model";

export type Stop = Point & { near: number };

export type Overhang = {
	left: number;
	right: number;
	up: number;
	down: number;
};

export const FLUSH: Overhang = { left: 0, right: 0, up: 0, down: 0 };

type Exit = { at: Point; upright: boolean };

export function routeForward(
	from: Point,
	to: Point,
	stations: readonly Stop[],
	routed: readonly (readonly Point[])[],
	ends: { from: Overhang; to: Overhang },
): { points: Point[]; cost: number } {
	const others = stations.filter(
		(p) =>
			!(p.x === from.x && p.y === from.y) && !(p.x === to.x && p.y === to.y),
	);
	const routes = clearOf(from, to, ends);
	let best = routes[0]?.points as Point[];
	let bestCost = Number.POSITIVE_INFINITY;
	routes.forEach(({ points, inner }, rank) => {
		const cost =
			1000 * others.filter((p) => nearRoute(p, points)).length +
			60 * shortEnds(inner) +
			40 * crossings(points, routed) +
			rank;
		if (cost < bestCost) {
			best = points;
			bestCost = cost;
		}
	});
	return { points: best, cost: bestCost };
}

function clearOf(
	from: Point,
	to: Point,
	ends: { from: Overhang; to: Overhang },
): { points: Point[]; inner: Point[] }[] {
	const sx = Math.sign(to.x - from.x);
	const sy = Math.sign(to.y - from.y);
	const piece = (a: Point | undefined, b: Point | undefined) =>
		a === undefined || b === undefined
			? null
			: a.x === b.x
				? true
				: a.y === b.y
					? false
					: null;
	const routes: { points: Point[]; inner: Point[] }[] = [];
	for (const start of exits(from, sx, sy, ends.from))
		for (const end of exits(to, -sx, -sy, ends.to)) {
			if (sx * (end.at.x - start.at.x) < 0 || sy * (end.at.y - start.at.y) < 0)
				continue;
			if (start.upright === false || end.upright === false)
				if (Math.abs(end.at.x - start.at.x) < 2 * METRO.stub) continue;
			for (const route of forwardRoutes(start.at, end.at)) {
				const leaves = piece(route[0], route[1]);
				const enters = piece(route.at(-2), route.at(-1));
				if (leaves !== start.upright || enters !== end.upright) continue;
				routes.push({ points: simplify([from, ...route, to]), inner: route });
			}
		}
	if (routes.length > 0) return routes;
	return forwardRoutes(from, to).map((route) => ({
		points: route,
		inner: route,
	}));
}

function exits(at: Point, sx: number, sy: number, side: Overhang): Exit[] {
	const across = sx > 0 ? side.right : sx < 0 ? side.left : 0;
	const along = sy > 0 ? side.down : sy < 0 ? side.up : 0;
	return [
		{ at: { x: at.x + sx * across, y: at.y }, upright: false },
		{ at: { x: at.x, y: at.y + sy * along }, upright: true },
	];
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
