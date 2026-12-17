import { METRO, type Point } from "./metro-model";

export function forwardPath(
	from: Point,
	to: Point,
	leavesMain: boolean,
	dropsClear = true,
): Point[] {
	const dy = to.y - from.y;
	const dx = to.x - from.x;
	if (dy === 0 || dx === 0) return [from, to];
	const sign = Math.sign(dy);
	if (leavesMain && !dropsClear) {
		const slant = Math.min(Math.abs(dx), Math.abs(dy));
		return dedupe([
			from,
			{ x: from.x + Math.sign(dx) * slant, y: from.y + sign * slant },
			{ x: to.x, y: from.y + sign * slant },
			to,
		]);
	}
	const bend = Math.min(Math.abs(dy), Math.abs(dx), METRO.drop);
	if (leavesMain) {
		return dedupe([
			from,
			{ x: from.x, y: to.y - sign * bend },
			{ x: from.x + Math.sign(dx) * bend, y: to.y },
			to,
		]);
	}
	const slant = Math.min(Math.abs(dy), Math.abs(dx));
	return dedupe([
		from,
		{ x: to.x - Math.sign(dx) * slant, y: from.y },
		{ x: to.x, y: to.y - sign * (Math.abs(dy) - slant) },
		to,
	]);
}

export function loopPath(
	from: Point,
	to: Point,
	climb: number,
	level: number,
): Point[] {
	if (from.x === to.x) return [from, to];
	return dedupe([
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

export const CHEVRON_STEP = 26;

export function lengthOf(points: readonly Point[]): number {
	let length = 0;
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1] as Point;
		const b = points[i] as Point;
		length += Math.hypot(b.x - a.x, b.y - a.y);
	}
	return length;
}

export function chevronStops(length: number, step = CHEVRON_STEP): number[] {
	const stops: number[] = [];
	for (let at = step / 2; at + step <= length; at += step) stops.push(at);
	return stops;
}

export function readableAngle(a: Point, b: Point): number {
	const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
	if (angle > 90) return angle - 180;
	if (angle < -90) return angle + 180;
	return angle;
}

export function cutCorners(points: readonly Point[], cut: number): Point[] {
	if (points.length < 3) return [...points];
	const out: Point[] = [points[0] as Point];
	for (let i = 1; i < points.length - 1; i++) {
		const corner = points[i] as Point;
		out.push(
			toward(corner, points[i - 1] as Point, cut),
			toward(corner, points[i + 1] as Point, cut),
		);
	}
	out.push(points.at(-1) as Point);
	return out;
}

export function chamfered(
	points: readonly Point[],
	cut: number = METRO.turn,
): string {
	return cutCorners(points, cut)
		.map((p, i) => `${i === 0 ? "M" : "L"}${round(p.x)},${round(p.y)}`)
		.join(" ");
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
