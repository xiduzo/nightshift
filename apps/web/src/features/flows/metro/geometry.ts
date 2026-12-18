import { type Box, METRO, type Point } from "./metro-model";

export function forwardRoutes(from: Point, to: Point): Point[][] {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	if (dy === 0 || dx === 0) return [[from, to]];
	const sx = Math.sign(dx);
	const sy = Math.sign(dy);
	const ax = Math.abs(dx);
	const ay = Math.abs(dy);
	const stub = METRO.stub;
	const away = Math.abs(to.y) > Math.abs(from.y);
	const via = (at: number, first = Math.max(0, at - stub)) => {
		const second = Math.max(0, ax - at - stub);
		const rest = ay - first - second;
		return simplify([
			from,
			{ x: from.x + sx * (at - first), y: from.y },
			{ x: from.x + sx * at, y: from.y + sy * first },
			{ x: from.x + sx * at, y: from.y + sy * (first + rest) },
			{ x: to.x - sx * (ax - at - second), y: to.y },
			to,
		]);
	};
	const turn = METRO.col / 2 - stub;
	const climb = (at: number, lane: number) => {
		const second = Math.max(0, ax - at - stub);
		const enter = Math.min(turn, Math.abs(ay - sy * lane - second));
		const away = Math.abs(lane);
		const top = sy * (ay - second);
		const bottom = lane + sy * enter;
		if (stub + away > at - enter || sy * (top - bottom) < 0) return null;
		return simplify([
			from,
			{ x: from.x + sx * Math.min(stub, at - enter - away), y: from.y },
			{
				x: from.x + sx * (Math.min(stub, at - enter - away) + away),
				y: from.y + lane,
			},
			{ x: from.x + sx * (at - enter), y: from.y + lane },
			{ x: from.x + sx * at, y: from.y + bottom },
			{ x: from.x + sx * at, y: from.y + top },
			{ x: to.x - sx * stub, y: to.y },
			to,
		]);
	};
	const half = METRO.row / 2;
	const rises = (spots: number[]) => {
		const routes: Point[][] = [];
		for (const lane of [
			0,
			sy * half,
			-sy * half,
			sy * 3 * half,
			-sy * 3 * half,
		])
			for (const at of [...spots].reverse()) {
				const route = climb(at, lane);
				if (route) routes.push(route);
			}
		return routes;
	};
	if (ax >= ay) {
		const across = (a: number) =>
			simplify([
				from,
				{ x: from.x + sx * a, y: from.y },
				{ x: from.x + sx * (a + ay), y: to.y },
				to,
			]);
		const slack = ax - ay;
		const early = across(Math.min(stub, slack));
		const late = across(slack - Math.min(stub, slack));
		const middle = across(slack / 2);
		const level = (at: number) =>
			simplify([
				from,
				{ x: from.x + sx * stub, y: from.y },
				{ x: from.x + sx * (stub + at), y: from.y + sy * at },
				{ x: to.x - sx * (stub + ay - at), y: from.y + sy * at },
				{ x: to.x - sx * stub, y: to.y },
				to,
			]);
		const heights: number[] = [];
		if (slack >= 2 * stub)
			for (let at = METRO.row / 2; at < ay; at += METRO.row) heights.push(at);
		const levels = (away ? heights : [...heights].reverse()).map(level);
		const rise = rises(halves(ax));
		const bends =
			slack < 2 * stub && ax >= 2 * stub
				? [via(Math.round(ax / 2))]
				: ([] as Point[][]);
		return away
			? [early, ...levels, middle, late, ...bends]
			: [...rise, late, ...levels, middle, early, ...bends];
	}
	const vias = away ? halves(ax).map((at) => via(at)) : rises(halves(ax));
	const peel = Math.min(stub, ax / 2);
	const late = simplify([
		from,
		{ x: from.x, y: from.y + sy * (ay - ax + peel) },
		{ x: to.x - sx * peel, y: to.y },
		to,
	]);
	const straight = simplify([
		from,
		{ x: from.x, y: from.y + sy * ((ay - ax) / 2) },
		{ x: to.x, y: to.y - sy * ((ay - ax) / 2) },
		to,
	]);
	return [...vias, late, straight];
}

function halves(ax: number): number[] {
	const out = new Set<number>();
	for (let at = METRO.col / 2; at < ax; at += METRO.col) {
		out.add(Math.round(at));
		out.add(Math.round(ax - at));
	}
	return [...out]
		.filter((at) => at >= METRO.col / 2 && ax - at >= METRO.col / 2)
		.sort((a, b) => a - b);
}

export function loopPath(
	from: Point,
	to: Point,
	climb: number,
	level: number,
): Point[] {
	if (from.x === to.x) return [from, to];
	return simplify([
		from,
		{ x: climb, y: from.y },
		{ x: climb, y: level },
		{ x: to.x, y: level },
		to,
	]);
}

function dedupe(points: readonly Point[]): Point[] {
	return points.filter(
		(p, i) => i === 0 || p.x !== points[i - 1]?.x || p.y !== points[i - 1]?.y,
	);
}

export function simplify(points: readonly Point[]): Point[] {
	const kept = dedupe(points);
	return kept.filter((p, i) => {
		const a = kept[i - 1];
		const b = kept[i + 1];
		if (!a || !b) return true;
		return (p.x - a.x) * (b.y - p.y) - (p.y - a.y) * (b.x - p.x) !== 0;
	});
}

export function lengthOf(points: readonly Point[]): number {
	let length = 0;
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1] as Point;
		const b = points[i] as Point;
		length += Math.hypot(b.x - a.x, b.y - a.y);
	}
	return length;
}

export function readableAngle(a: Point, b: Point): number {
	const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
	if (angle > 90) return angle - 180;
	if (angle < -90) return angle + 180;
	return angle;
}

export function cutCorners(
	points: readonly Point[],
	cuts: readonly number[],
): Point[] {
	if (points.length < 3) return [...points];
	const out: Point[] = [points[0] as Point];
	for (let i = 1; i < points.length - 1; i++) {
		const before = points[i - 1] as Point;
		const corner = points[i] as Point;
		const after = points[i + 1] as Point;
		if (!square(before, corner, after)) {
			out.push(corner);
			continue;
		}
		const room = Math.min(
			Math.hypot(corner.x - before.x, corner.y - before.y),
			Math.hypot(after.x - corner.x, after.y - corner.y),
		);
		const cut = Math.min(cuts[i - 1] ?? METRO.turn, room / 2);
		out.push(toward(corner, before, cut), toward(corner, after, cut));
	}
	out.push(points.at(-1) as Point);
	return out;
}

export function chamfered(
	points: readonly Point[],
	cuts: readonly number[],
): string {
	return cutCorners(points, cuts)
		.map((p, i) => `${i === 0 ? "M" : "L"}${round(p.x)},${round(p.y)}`)
		.join(" ");
}

function square(before: Point, corner: Point, after: Point): boolean {
	const ux = corner.x - before.x;
	const uy = corner.y - before.y;
	const vx = after.x - corner.x;
	const vy = after.y - corner.y;
	const dot = ux * vx + uy * vy;
	return Math.abs(dot) < 1e-6 * Math.hypot(ux, uy) * Math.hypot(vx, vy);
}

function round(value: number): number {
	return Math.round(value * 100) / 100;
}

function toward(from: Point, to: Point, distance: number): Point {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const length = Math.hypot(dx, dy);
	if (length === 0) return from;
	const step = Math.min(distance, length / 2);
	return { x: from.x + (dx / length) * step, y: from.y + (dy / length) * step };
}

export function distanceToSegment(p: Point, a: Point, b: Point): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const length = dx * dx + dy * dy;
	const t =
		length === 0
			? 0
			: Math.max(
					0,
					Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length),
				);
	return Math.hypot(p.x - (a.x + dx * t), p.y - (a.y + dy * t));
}

export function grow(box: Box, by: number): Box {
	return { x0: box.x0 - by, y0: box.y0 - by, x1: box.x1 + by, y1: box.y1 + by };
}

export function distanceToBox(p: Point, box: Box): number {
	const dx = Math.max(box.x0 - p.x, 0, p.x - box.x1);
	const dy = Math.max(box.y0 - p.y, 0, p.y - box.y1);
	return Math.hypot(dx, dy);
}

export function segmentHitsBox(a: Point, b: Point, box: Box): boolean {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const range = { t0: 0, t1: 1 };
	return (
		clip(-dx, a.x - box.x0, range) &&
		clip(dx, box.x1 - a.x, range) &&
		clip(-dy, a.y - box.y0, range) &&
		clip(dy, box.y1 - a.y, range)
	);
}

function clip(p: number, q: number, range: { t0: number; t1: number }) {
	if (p === 0) return !(q < 0);
	const r = q / p;
	if (p < 0) range.t0 = Math.max(range.t0, r);
	else range.t1 = Math.min(range.t1, r);
	return !(range.t0 > range.t1);
}

export function boxOf(points: readonly Point[]): Box {
	const box = {
		x0: Number.POSITIVE_INFINITY,
		y0: Number.POSITIVE_INFINITY,
		x1: Number.NEGATIVE_INFINITY,
		y1: Number.NEGATIVE_INFINITY,
	};
	for (const p of points) {
		box.x0 = Math.min(box.x0, p.x);
		box.y0 = Math.min(box.y0, p.y);
		box.x1 = Math.max(box.x1, p.x);
		box.y1 = Math.max(box.y1, p.y);
	}
	return box;
}

const SLACK = 1e-6;

export function apart(a: Box, b: Box, limit = 0): boolean {
	const reach = limit + SLACK;
	return (
		a.x0 - b.x1 > reach ||
		b.x0 - a.x1 > reach ||
		a.y0 - b.y1 > reach ||
		b.y0 - a.y1 > reach
	);
}
