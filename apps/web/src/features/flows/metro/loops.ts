import { apart, boxOf, loopPath } from "./geometry";
import { type Box, METRO, type Point } from "./metro-model";

export type Loop = { key: string; from: Point; to: Point };

export type LoopPlan = { climb: number; level: number; cut: number };

export type Place = Point & { dashed: boolean };

const NEAR = 24;

type Side = { loop: Loop; climb: number; base: number; up: boolean };

export function planLoops(
	loops: readonly Loop[],
	places: readonly Place[],
	forward: readonly Point[][],
	gap: number,
): Map<string, LoopPlan> {
	const plans = new Map<string, LoopPlan>();
	const stations = places.filter((place) => !place.dashed);
	const top = Math.min(0, ...stations.map((p) => p.y));
	const choices = loops.map((loop) => {
		const over: Side = {
			loop,
			up: true,
			climb: clearClimb(loop.from, stations, forward),
			base: top - METRO.loopGap,
		};
		const cost = (side: Side) =>
			crossings(
				loopPath(loop.from, loop.to, side.climb, side.base),
				loop,
				places,
				forward,
			);
		const [under, below] = [
			Math.max(loop.from.y, loop.to.y),
			lowest(loop, places, forward),
		]
			.map(
				(low): Side => ({
					loop,
					up: false,
					climb: loop.from.x,
					base: low + METRO.loopGap,
				}),
			)
			.map((side): [Side, number] => [side, cost(side)])
			.reduce((best, next) => (next[1] < best[1] ? next : best));
		return { over, under, above: cost(over), below };
	});
	const settled = choices.filter((choice) => choice.above !== choice.below);
	const sides = choices.map(({ over, under, above, below }): Side => {
		if (above !== below) return above < below ? over : under;
		const target = (choice: (typeof choices)[number]) =>
			choice.over.loop.to.x === over.loop.to.x &&
			choice.over.loop.to.y === over.loop.to.y;
		const lean = settled
			.filter(target)
			.reduce((sum, choice) => sum + (choice.above < choice.below ? 1 : -1), 0);
		if (lean !== 0) return lean > 0 ? over : under;
		return over.loop.to.y > 0 ? under : over;
	});
	nest(
		sides.filter((side) => side.up),
		gap,
		plans,
	);
	nest(
		sides.filter((side) => !side.up),
		gap,
		plans,
	);
	return plans;
}

function lowest(
	loop: Loop,
	stations: readonly Point[],
	forward: readonly Point[][],
): number {
	const x0 = Math.min(loop.from.x, loop.to.x) - NEAR;
	const x1 = Math.max(loop.from.x, loop.to.x) + NEAR;
	let low = Math.max(loop.from.y, loop.to.y);
	for (const s of stations)
		if (s.x >= x0 && s.x <= x1) low = Math.max(low, s.y);
	for (const points of forward)
		for (const [i, b] of points.slice(1).entries()) {
			const a = points[i] as Point;
			const lo = Math.max(x0, Math.min(a.x, b.x));
			const hi = Math.min(x1, Math.max(a.x, b.x));
			if (lo > hi) continue;
			for (const x of [lo, hi])
				low = Math.max(
					low,
					a.x === b.x
						? Math.max(a.y, b.y)
						: a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x),
				);
		}
	return low;
}

function crossings(
	path: readonly Point[],
	loop: Loop,
	places: readonly Place[],
	forward: readonly Point[][],
): number {
	const own = (p: Point) =>
		(Math.abs(p.x - loop.from.x) < NEAR &&
			Math.abs(p.y - loop.from.y) < NEAR) ||
		(Math.abs(p.x - loop.to.x) < NEAR && Math.abs(p.y - loop.to.y) < NEAR);
	const boxes = forward.map((points) => boxOf(points));
	let count = 0;
	for (const [i, d] of path.slice(1).entries()) {
		const c = path[i] as Point;
		count += Math.hypot(d.x - c.x, d.y - c.y) / (4 * METRO.col);
		for (const s of places)
			if (!own(s) && distance(s, c, d) < NEAR) count += s.dashed ? 30 : 100;
		const piece = boxOf([c, d]);
		for (const [k, points] of forward.entries()) {
			if (apart(piece, boxes[k] as Box, 1)) continue;
			for (const [j, b] of points.slice(1).entries()) {
				const a = points[j] as Point;
				const hit = meets(a, b, c, d);
				if (hit && !own(hit)) count += 1;
			}
		}
	}
	return count;
}

function distance(p: Point, a: Point, b: Point): number {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	const t = Math.max(
		0,
		Math.min(
			1,
			((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1),
		),
	);
	return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

function meets(a: Point, b: Point, c: Point, d: Point): Point | null {
	const r = { x: b.x - a.x, y: b.y - a.y };
	const q = { x: d.x - c.x, y: d.y - c.y };
	const across = r.x * q.y - r.y * q.x;
	if (Math.abs(across) < 1e-9) return null;
	const t = ((c.x - a.x) * q.y - (c.y - a.y) * q.x) / across;
	const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / across;
	if (t < 0 || t > 1 || u < 0 || u > 1) return null;
	return { x: a.x + t * r.x, y: a.y + t * r.y };
}

function nest(
	sides: readonly Side[],
	gap: number,
	plans: Map<string, LoopPlan>,
): void {
	const range = (side: Side): [number, number] => [
		Math.min(side.climb, side.loop.to.x),
		Math.max(side.climb, side.loop.to.x),
	];
	const placed: { range: [number, number]; depth: number; level: number }[] =
		[];
	const width = (side: Side) => range(side)[1] - range(side)[0];
	const sink = (side: Side) => (side.up ? -side.base : side.base);
	const order = [...sides].sort(
		(a, b) => width(a) - width(b) || sink(a) - sink(b),
	);
	for (const side of order) {
		const [x0, x1] = range(side);
		const inside = placed.filter(
			(other) => other.range[0] <= x1 + 1 && x0 - 1 <= other.range[1],
		);
		const depth =
			inside.length > 0 ? Math.max(...inside.map((o) => o.depth)) + 1 : 0;
		const level = side.up
			? Math.min(side.base, ...inside.map((o) => o.level - gap))
			: Math.max(side.base, ...inside.map((o) => o.level + gap));
		placed.push({ range: [x0, x1], depth, level });
		plans.set(side.loop.key, {
			climb: side.climb,
			level,
			cut: METRO.turn + (2 - Math.SQRT2) * gap * depth,
		});
	}
}

export function clearClimb(
	from: Point,
	stations: readonly Point[],
	forward: readonly Point[][],
): number {
	for (const crossing of [false, true])
		for (let k = 0; k < 80; k++) {
			const x = from.x + (k * METRO.col) / 2;
			if (passes(x, from, stations)) break;
			if (!blocked(x, from, stations, crossing ? [] : forward)) return x;
		}
	return from.x;
}

function passes(x: number, from: Point, stations: readonly Point[]): boolean {
	return stations.some(
		(s) => Math.abs(s.y - from.y) < 1 && s.x > from.x + 1 && s.x < x + NEAR,
	);
}

function blocked(
	x: number,
	from: Point,
	stations: readonly Point[],
	forward: readonly Point[][],
): boolean {
	const higher = (y: number) => y < from.y - 1;
	if (
		stations.some(
			(s) =>
				!(s.x === from.x && s.y === from.y) &&
				Math.abs(s.x - x) < NEAR &&
				higher(s.y),
		)
	)
		return true;
	return forward.some((points) =>
		points.slice(1).some((b, i) => {
			const a = points[i] as Point;
			if (a.x === b.x)
				return Math.abs(a.x - x) < 1 && (higher(a.y) || higher(b.y));
			const lo = Math.min(a.x, b.x);
			const hi = Math.max(a.x, b.x);
			if (x <= lo - 1 || x >= hi + 1) return false;
			const t = Math.min(1, Math.max(0, (x - a.x) / (b.x - a.x)));
			return higher(a.y + (b.y - a.y) * t);
		}),
	);
}
