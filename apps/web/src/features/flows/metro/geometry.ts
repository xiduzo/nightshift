import { type Arrow, METRO, type Point } from "./metro-model";

export function forwardPath(
	from: Point,
	to: Point,
	leavesMain: boolean,
): Point[] {
	const dy = to.y - from.y;
	const dx = to.x - from.x;
	if (dy === 0 || dx === 0) return [from, to];
	const sign = Math.sign(dy);
	const steep = Math.abs(dy) > dx;
	if (leavesMain) {
		return steep
			? [from, { x: from.x, y: to.y - sign * dx }, to]
			: [from, { x: from.x + Math.abs(dy), y: to.y }, to];
	}
	return steep
		? [from, { x: to.x, y: from.y + sign * dx }, to]
		: [from, { x: to.x - Math.abs(dy), y: from.y }, to];
}

export function loopPath(from: Point, to: Point, level: number): Point[] {
	if (from.x === to.x) return [from, to];
	return dedupe([from, { x: from.x, y: level }, { x: to.x, y: level }, to]);
}

function dedupe(points: readonly Point[]): Point[] {
	return points.filter(
		(p, i) => i === 0 || p.x !== points[i - 1]?.x || p.y !== points[i - 1]?.y,
	);
}

const ARROW_EVERY = 150;
const ARROW_CLEAR = 48;
const STATION_CLEAR = 26;

export function arrowsAlong(
	points: readonly Point[],
	label: Point | null,
): Arrow[] {
	const arrows: Arrow[] = [];
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1] as Point;
		const b = points[i] as Point;
		const length = Math.hypot(b.x - a.x, b.y - a.y);
		if (length < STATION_CLEAR * 2 + 8) continue;
		const angle = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
		const count = Math.max(1, Math.round(length / ARROW_EVERY));
		const spots = [];
		for (let k = 0; k < count; k++) spots.push((k + 0.5) / count);
		if (label && count === 1) spots.splice(0, 1, 0.25, 0.75);
		for (const t of spots) {
			const at = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
			const nearLabel =
				label && Math.hypot(at.x - label.x, at.y - label.y) < ARROW_CLEAR;
			const nearEnd =
				Math.hypot(at.x - a.x, at.y - a.y) < STATION_CLEAR ||
				Math.hypot(at.x - b.x, at.y - b.y) < STATION_CLEAR;
			if (!nearLabel && !nearEnd) arrows.push({ ...at, angle });
		}
	}
	return arrows;
}

export function labelSpot(points: readonly Point[]): Point | null {
	let longest = 0;
	let spot: Point | null = null;
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1] as Point;
		const b = points[i] as Point;
		if (a.y !== b.y) continue;
		const length = Math.abs(b.x - a.x);
		if (length > longest) {
			longest = length;
			spot = { x: (a.x + b.x) / 2, y: a.y };
		}
	}
	return spot;
}

export function chamfered(points: readonly Point[], cut = METRO.turn): string {
	if (points.length < 3) {
		return points
			.map((p, i) => `${i === 0 ? "M" : "L"}${p.x},${p.y}`)
			.join(" ");
	}
	const parts: string[] = [];
	const first = points[0] as Point;
	parts.push(`M${first.x},${first.y}`);
	for (let i = 1; i < points.length - 1; i++) {
		const prev = points[i - 1] as Point;
		const corner = points[i] as Point;
		const next = points[i + 1] as Point;
		const into = toward(corner, prev, cut);
		const out = toward(corner, next, cut);
		parts.push(
			`L${into.x},${into.y}`,
			`Q${corner.x},${corner.y} ${out.x},${out.y}`,
		);
	}
	const last = points.at(-1) as Point;
	parts.push(`L${last.x},${last.y}`);
	return parts.join(" ");
}

function toward(from: Point, to: Point, distance: number): Point {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const length = Math.hypot(dx, dy);
	if (length === 0) return from;
	const step = Math.min(distance, length / 2);
	return { x: from.x + (dx / length) * step, y: from.y + (dy / length) * step };
}
