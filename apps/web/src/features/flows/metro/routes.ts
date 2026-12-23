import {
	apart,
	boxOf,
	distanceToSegment,
	forwardRoutes,
	simplify,
} from "./geometry";
import { type Box, METRO, type Point } from "./metro-model";

export type Stop = Point & { near: number };

export type Track = { points: readonly Point[]; box: Box };

export function trackOf(points: readonly Point[]): Track {
	return { points, box: boxOf(points) };
}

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
	routed: readonly Track[],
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
		const box = boxOf(points);
		const ahead =
			1000 * others.filter((p) => nearRoute(p, points, box)).length +
			60 * shortEnds(inner);
		if (ahead + rank >= bestCost) return;
		const crossed = crossings(points, routed, box);
		const cost = ahead + 40 * crossed.count + 30 * crossed.tight + rank;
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
	const made: { start: Point; end: Point; routes: Point[][] }[] = [];
	const between = (start: Point, end: Point) => {
		const known = made.find(
			(each) =>
				each.start.x === start.x &&
				each.start.y === start.y &&
				each.end.x === end.x &&
				each.end.y === end.y,
		);
		if (known) return known.routes;
		const fresh = forwardRoutes(start, end);
		made.push({ start, end, routes: fresh });
		return fresh;
	};
	for (const start of exits(from, sx, sy, ends.from))
		for (const end of exits(to, -sx, -sy, ends.to)) {
			if (sx * (end.at.x - start.at.x) < 0 || sy * (end.at.y - start.at.y) < 0)
				continue;
			if (start.upright === false || end.upright === false)
				if (Math.abs(end.at.x - start.at.x) < 2 * METRO.stub) continue;
			for (const route of between(start.at, end.at)) {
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

function nearRoute(point: Stop, route: readonly Point[], box: Box): boolean {
	if (
		apart(
			box,
			{ x0: point.x, y0: point.y, x1: point.x, y1: point.y },
			point.near,
		)
	)
		return false;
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

export function crossings(
	route: readonly Point[],
	routed: readonly Track[],
	box: Box = boxOf(route),
): { count: number; tight: number } {
	const bends = route.slice(1, -1);
	let count = 0;
	let tight = 0;
	for (const track of routed) {
		if (apart(box, track.box, 1)) continue;
		const other = track.points;
		for (let i = 1; i < route.length; i++)
			for (let j = 1; j < other.length; j++) {
				const at = meeting(
					route[i - 1] as Point,
					route[i] as Point,
					other[j - 1] as Point,
					other[j] as Point,
				);
				if (at === null) continue;
				count++;
				const nearest = Math.min(
					...bends.map((bend) => Math.hypot(bend.x - at.x, bend.y - at.y)),
				);
				tight += Math.max(0, 1 - nearest / (2 * METRO.stub));
			}
	}
	return { count, tight };
}

export function nearMisses(
	route: readonly Point[],
	routed: readonly Track[],
): number {
	const box = boxOf(route);
	let count = 0;
	for (const track of routed) {
		if (apart(box, track.box, METRO.line + 1)) continue;
		const other = track.points;
		for (let i = 1; i < route.length; i++)
			for (let j = 1; j < other.length; j++)
				if (
					beside(
						route[i - 1] as Point,
						route[i] as Point,
						other[j - 1] as Point,
						other[j] as Point,
					)
				)
					count++;
	}
	return count;
}

function beside(a: Point, b: Point, c: Point, d: Point): boolean {
	const length = Math.hypot(b.x - a.x, b.y - a.y);
	if (length < 1) return false;
	const u = { x: (b.x - a.x) / length, y: (b.y - a.y) / length };
	const v = { x: d.x - c.x, y: d.y - c.y };
	if (Math.abs(u.x * v.y - u.y * v.x) > 1e-6) return false;
	const apart = Math.abs((c.x - a.x) * u.y - (c.y - a.y) * u.x);
	if (apart < 0.5 || apart > METRO.line) return false;
	const along = (p: Point) => (p.x - a.x) * u.x + (p.y - a.y) * u.y;
	const [lo, hi] = [along(c), along(d)].sort((x, y) => x - y) as [
		number,
		number,
	];
	return Math.min(hi, length) - Math.max(lo, 0) > 1;
}

function meeting(a: Point, b: Point, c: Point, d: Point): Point | null {
	const rx = b.x - a.x;
	const ry = b.y - a.y;
	const sx = d.x - c.x;
	const sy = d.y - c.y;
	const across = rx * sy - ry * sx;
	if (Math.abs(across) < 1e-9) return null;
	const t = ((c.x - a.x) * sy - (c.y - a.y) * sx) / across;
	const u = ((c.x - a.x) * ry - (c.y - a.y) * rx) / across;
	if (!inside(t) || !inside(u)) return null;
	return { x: a.x + t * rx, y: a.y + t * ry };
}

function inside(v: number): boolean {
	return v > 1e-9 && v < 1 - 1e-9;
}
