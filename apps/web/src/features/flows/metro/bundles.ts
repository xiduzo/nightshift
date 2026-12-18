import { METRO, type MetroLine, type Point } from "./metro-model";

type Seg = {
	line: MetroLine;
	i: number;
	key: string;
	d: Point;
	t0: number;
	t1: number;
};

type Walker = { line: MetroLine; i: number; step: 1 | -1 };

type Corner = {
	line: MetroLine;
	k: number;
	key: string;
	m: number;
	turn: number;
};

export const BAND_GAP = METRO.seam + METRO.line;

export function bundle(lines: readonly MetroLine[]): void {
	const gap = BAND_GAP;
	const slots = new Map(
		lines.map((line) => [line, line.points.slice(1).map(() => 0)]),
	);
	const corridors = new Map<string, Seg[]>();
	for (const seg of lines.flatMap(segmentsOf)) {
		const corridor = corridors.get(seg.key);
		if (corridor) corridor.push(seg);
		else corridors.set(seg.key, [seg]);
	}
	for (const corridor of corridors.values())
		for (const cluster of clusters(corridor)) {
			if (cluster.length < 2) continue;
			const trunk = trunkOf(cluster);
			const order = slotOrder(cluster, trunk);
			const all = [...order.values()];
			const base =
				trunk.line.kind === "usual"
					? (order.get(trunk) ?? 0)
					: (Math.min(...all) + Math.max(...all)) / 2;
			for (const seg of cluster) {
				const line = slots.get(seg.line);
				if (line) line[seg.i] = (order.get(seg) ?? 0) - base;
			}
		}
	const corners: Corner[] = [];
	for (const line of lines)
		corners.push(...shift(line, slots.get(line) ?? [], gap));
	const inner = new Map<string, number>();
	for (const corner of corners)
		inner.set(corner.key, Math.min(inner.get(corner.key) ?? 0, corner.m));
	for (const corner of corners) {
		const extra = corner.m - (inner.get(corner.key) ?? 0);
		const base = corner.line.cuts[corner.k - 1] ?? METRO.turn;
		corner.line.cuts[corner.k - 1] = base + spread(corner.turn) * gap * extra;
	}
}

function spread(turn: number): number {
	return Math.abs(turn - Math.PI / 2) < 0.01 ? 2 - Math.SQRT2 : 0;
}

function direction(a: Point, b: Point): { key: string; d: Point } | null {
	const dx = b.x - a.x;
	const dy = b.y - a.y;
	if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) return null;
	if (Math.abs(dx) < 0.5) return { key: "v", d: { x: 0, y: 1 } };
	if (Math.abs(dy) < 0.5) return { key: "h", d: { x: 1, y: 0 } };
	if (Math.abs(Math.abs(dx) - Math.abs(dy)) > 0.5) return null;
	const r = Math.SQRT1_2;
	return Math.sign(dx) === Math.sign(dy)
		? { key: "d", d: { x: r, y: r } }
		: { key: "a", d: { x: r, y: -r } };
}

function segmentsOf(line: MetroLine): Seg[] {
	const segs: Seg[] = [];
	for (let i = 0; i + 1 < line.points.length; i++) {
		const a = line.points[i] as Point;
		const b = line.points[i + 1] as Point;
		const found = direction(a, b);
		if (!found) continue;
		const { d } = found;
		const across = dot(a, normal(d));
		const ta = dot(a, d);
		const tb = dot(b, d);
		segs.push({
			line,
			i,
			key: `${found.key}:${Math.round(across * 2) / 2}`,
			d,
			t0: Math.min(ta, tb),
			t1: Math.max(ta, tb),
		});
	}
	return segs;
}

function clusters(corridor: readonly Seg[]): Seg[][] {
	const sorted = [...corridor].sort((a, b) => a.t0 - b.t0);
	const out: Seg[][] = [];
	let reach = Number.NEGATIVE_INFINITY;
	for (const seg of sorted) {
		const last = out.at(-1);
		if (last && seg.t0 < reach - 1) {
			last.push(seg);
			reach = Math.max(reach, seg.t1);
		} else {
			out.push([seg]);
			reach = seg.t1;
		}
	}
	return out;
}

function overlaps(a: Seg, b: Seg): boolean {
	return Math.min(a.t1, b.t1) - Math.max(a.t0, b.t0) > 1;
}

function slotOrder(cluster: readonly Seg[], trunk: Seg): Map<Seg, number> {
	const after = new Map<Seg, Seg[]>(cluster.map((seg) => [seg, []]));
	const waiting = new Map<Seg, number>(cluster.map((seg) => [seg, 0]));
	cluster.forEach((a, index) => {
		for (const b of cluster.slice(index + 1)) {
			if (a.line === b.line || !overlaps(a, b)) continue;
			const side = sideOf(a, b);
			const [low, high] = side > 0 ? [b, a] : [a, b];
			after.get(low)?.push(high);
			waiting.set(high, (waiting.get(high) ?? 0) + 1);
		}
	});
	const slot = new Map<Seg, number>(cluster.map((seg) => [seg, 0]));
	const done = new Set<Seg>();
	const ready = cluster.filter((seg) => waiting.get(seg) === 0);
	while (done.size < cluster.length) {
		const next =
			ready.shift() ??
			[...cluster]
				.filter((seg) => !done.has(seg))
				.sort((a, b) => (waiting.get(a) ?? 0) - (waiting.get(b) ?? 0))[0];
		if (!next || done.has(next)) continue;
		done.add(next);
		for (const high of after.get(next) ?? []) {
			slot.set(high, Math.max(slot.get(high) ?? 0, (slot.get(next) ?? 0) + 1));
			const left = (waiting.get(high) ?? 0) - 1;
			waiting.set(high, left);
			if (left === 0 && !done.has(high)) ready.push(high);
		}
	}
	const below = new Map<Seg, Seg[]>(cluster.map((seg) => [seg, []]));
	for (const [low, highs] of after)
		for (const high of highs) below.get(high)?.push(low);
	const middle = slot.get(trunk) ?? 0;
	for (let moved = true, rounds = 0; moved && rounds < 50; rounds++) {
		moved = false;
		for (const seg of cluster) {
			const now = slot.get(seg) ?? 0;
			const next =
				now < middle
					? Math.min(
							middle,
							...(after.get(seg) ?? []).map(
								(high) => (slot.get(high) ?? 0) - 1,
							),
						)
					: Math.max(
							middle,
							...(below.get(seg) ?? []).map((low) => (slot.get(low) ?? 0) + 1),
						);
			if (next !== now && Math.abs(next - middle) < Math.abs(now - middle)) {
				slot.set(seg, next);
				moved = true;
			}
		}
	}
	return slot;
}

function trunkOf(cluster: readonly Seg[]): Seg {
	const weight = (seg: Seg) =>
		(seg.line.kind === "usual" ? 1e6 : 0) + seg.t1 - seg.t0;
	return cluster.reduce((top, seg) => (weight(seg) > weight(top) ? seg : top));
}

function sideOf(a: Seg, b: Seg): number {
	for (const sense of [1, -1] as const) {
		const w = scale(a.d, sense);
		const side = walk(walker(a, w), walker(b, w), w, 0);
		if (side !== 0) return sense * side;
	}
	const travel = walker(a, a.d).step;
	return (
		travel *
		(Math.sign(RANK[a.line.kind] - RANK[b.line.kind]) ||
			(a.line.id < b.line.id ? -1 : 1))
	);
}

const RANK: Record<MetroLine["kind"], number> = {
	usual: 0,
	you: 1,
	fixing: 2,
	ends: 3,
};

function walker(seg: Seg, w: Point): Walker {
	const a = seg.line.points[seg.i] as Point;
	const b = seg.line.points[seg.i + 1] as Point;
	return { line: seg.line, i: seg.i, step: dot(sub(b, a), w) > 0 ? 1 : -1 };
}

function exitOf(walker: Walker): Point {
	const p = walker.line.points;
	return (walker.step > 0 ? p[walker.i + 1] : p[walker.i]) as Point;
}

function nextOf(walker: Walker): Walker | null {
	const i = walker.i + walker.step;
	if (i < 0 || i + 1 >= walker.line.points.length) return null;
	return { ...walker, i };
}

function headingOf(walker: Walker): Point {
	const p = walker.line.points;
	const a = p[walker.i] as Point;
	const b = p[walker.i + 1] as Point;
	return unit(walker.step > 0 ? sub(b, a) : sub(a, b));
}

function walk(a: Walker, b: Walker, w: Point, depth: number): number {
	if (depth > 8) return 0;
	const angle = (u: Point) => Math.atan2(dot(u, normal(w)), dot(u, w));
	const ea = dot(exitOf(a), w);
	const eb = dot(exitOf(b), w);
	const na = nextOf(a);
	const nb = nextOf(b);
	if (ea < eb - 1) return na ? Math.sign(angle(headingOf(na))) : 0;
	if (eb < ea - 1) return nb ? -Math.sign(angle(headingOf(nb))) : 0;
	if (!na || !nb) return 0;
	const aa = angle(headingOf(na));
	const ab = angle(headingOf(nb));
	if (Math.abs(aa - ab) > 0.01) return Math.sign(aa - ab);
	return walk(na, nb, headingOf(na), depth + 1);
}

function shift(
	line: MetroLine,
	slots: readonly number[],
	gap: number,
): Corner[] {
	const p = [...line.points];
	if (p.length < 2) return [];
	const offsets = slots.map((slot, i) => {
		const found = direction(p[i] as Point, p[i + 1] as Point);
		return found ? scale(normal(found.d), slot * gap) : { x: 0, y: 0 };
	});
	const moved: Point[] = p.map((point, k) => {
		if (k === 0) return add(point, offsets[0] as Point);
		if (k === p.length - 1) return add(point, offsets[k - 1] as Point);
		return meet(
			add(point, offsets[k - 1] as Point),
			sub(point, p[k - 1] as Point),
			add(point, offsets[k] as Point),
			sub(p[k + 1] as Point, point),
		);
	});
	dropReversed(line, p, moved, offsets);
	const corners: Corner[] = [];
	for (let k = 1; k < p.length - 1; k++) {
		const u = unit(sub(p[k] as Point, p[k - 1] as Point));
		const v = unit(sub(p[k + 1] as Point, p[k] as Point));
		const turn = Math.acos(Math.max(-1, Math.min(1, dot(u, v))));
		const inside = Math.sign(cross(u, v));
		const m = (-inside * dot(offsets[k - 1] as Point, normal(u))) / gap;
		const at = p[k] as Point;
		const pair = [dirKey(u), dirKey(scale(v, -1))].sort().join("/");
		corners.push({
			line,
			k,
			key: `${Math.round(at.x)}:${Math.round(at.y)}:${pair}`,
			m,
			turn,
		});
	}
	line.points = moved;
	return corners;
}

function dropReversed(
	line: MetroLine,
	p: Point[],
	moved: Point[],
	offsets: Point[],
): void {
	for (let k = 1; k + 2 < p.length; ) {
		const a = p[k] as Point;
		const b = p[k + 1] as Point;
		if (dot(sub(moved[k + 1] as Point, moved[k] as Point), sub(b, a)) > 0) {
			k++;
			continue;
		}
		const before = sub(a, p[k - 1] as Point);
		const after = sub(p[k + 2] as Point, b);
		moved.splice(
			k,
			2,
			meet(moved[k] as Point, before, moved[k + 1] as Point, after),
		);
		p.splice(k, 2, meet(a, before, b, after));
		offsets.splice(k, 1);
		line.cuts.splice(k, 1);
		k = Math.max(1, k - 1);
	}
}

function meet(p: Point, u: Point, q: Point, v: Point): Point {
	const denominator = cross(u, v);
	if (Math.abs(denominator) < 1e-9) return q;
	const s = cross(sub(q, p), v) / denominator;
	return add(p, scale(u, s));
}

function dirKey(u: Point): string {
	return `${Math.round(u.x * 2)},${Math.round(u.y * 2)}`;
}

function normal(d: Point): Point {
	return { x: -d.y, y: d.x };
}

function dot(a: Point, b: Point): number {
	return a.x * b.x + a.y * b.y;
}

function cross(a: Point, b: Point): number {
	return a.x * b.y - a.y * b.x;
}

function add(a: Point, b: Point): Point {
	return { x: a.x + b.x, y: a.y + b.y };
}

function sub(a: Point, b: Point): Point {
	return { x: a.x - b.x, y: a.y - b.y };
}

function scale(a: Point, by: number): Point {
	return { x: a.x * by, y: a.y * by };
}

function unit(a: Point): Point {
	const length = Math.hypot(a.x, a.y);
	return length === 0 ? a : scale(a, 1 / length);
}
