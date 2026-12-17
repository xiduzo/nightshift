import { METRO, type Point } from "./metro-model";

export type Loop = { key: string; from: Point; to: Point };

export type LoopPlan = { climb: number; level: number; cut: number };

const NEAR = 24;

export function planLoops(
	loops: readonly Loop[],
	stations: readonly Point[],
	forward: readonly Point[][],
	gap: number,
): Map<string, LoopPlan> {
	const plans = new Map<string, LoopPlan>();
	const above = loops.filter((loop) => loop.to.y <= 0);
	const below = loops.filter((loop) => loop.to.y > 0);
	const top = Math.min(0, ...stations.map((p) => p.y));
	nest(
		above.map((loop) => ({
			loop,
			climb: clearClimb(loop.from, stations, forward),
		})),
		(depth) => top - METRO.loopGap - depth * gap,
		gap,
		plans,
	);
	nest(
		below.map((loop) => ({ loop, climb: loop.from.x })),
		(depth, loop) =>
			Math.max(loop.from.y, loop.to.y) + METRO.loopGap + depth * gap,
		gap,
		plans,
	);
	return plans;
}

function nest(
	loops: { loop: Loop; climb: number }[],
	levelOf: (depth: number, loop: Loop) => number,
	gap: number,
	plans: Map<string, LoopPlan>,
): void {
	const range = (entry: { loop: Loop; climb: number }): [number, number] => [
		Math.min(entry.climb, entry.loop.to.x),
		Math.max(entry.climb, entry.loop.to.x),
	];
	const placed: { range: [number, number]; depth: number }[] = [];
	const order = [...loops].sort(
		(a, b) => range(a)[1] - range(a)[0] - (range(b)[1] - range(b)[0]),
	);
	for (const entry of order) {
		const [x0, x1] = range(entry);
		const inside = placed.filter(
			(other) => other.range[0] <= x1 + 1 && x0 - 1 <= other.range[1],
		);
		const depth =
			inside.length > 0 ? Math.max(...inside.map((o) => o.depth)) + 1 : 0;
		placed.push({ range: [x0, x1], depth });
		plans.set(entry.loop.key, {
			climb: entry.climb,
			level: levelOf(depth, entry.loop),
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
