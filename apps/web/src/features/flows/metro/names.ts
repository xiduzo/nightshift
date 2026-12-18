import {
	apart,
	boxOf,
	cutCorners,
	distanceToBox,
	distanceToSegment,
	readableAngle,
} from "./geometry";
import { type Box, METRO, type MetroLine, type Point } from "./metro-model";

const HEIGHT = 20;
const CLEAR = 10;
const STEP = 6;
const CHAR = 7.2;
const TIGHT = 200;

type Pill = { from: Point; to: Point; box: Box };

type Probe = { points: () => Point[]; box: Box };

export function nameWidth(text: string, max: number | null): number {
	const name = text.length * CHAR + 18;
	return max === null ? name : name + 4 + (String(max).length + 1) * CHAR + 16;
}

export function nameRoom(text: string): number {
	return nameWidth(text, null) + 2 * CLEAR;
}

export function placeNames(
	lines: readonly MetroLine[],
	named: ReadonlyMap<MetroLine, string>,
	taken: { stations: readonly Box[]; captions: readonly Box[] },
): { line: MetroLine; need: number }[] {
	const short: { line: MetroLine; need: number }[] = [];
	const placed: Pill[] = [];
	const tracks = lines.map((line) => ({ line, ...trackOf(line.points) }));
	const place = (
		line: MetroLine,
		text: string,
		own: readonly MetroLine[],
	): number => {
		const half = HEIGHT / 2;
		const reach = half + METRO.line / 2;
		const area = boxOf(cutCorners(line.points, line.cuts));
		const close = (box: Box, limit: number) => !apart(area, box, limit);
		const stations = taken.stations.filter((box) => close(box, half + CLEAR));
		const captions = taken.captions.filter((box) => close(box, half + CLEAR));
		const pills = placed.filter((pill) => close(pill.box, HEIGHT + CLEAR));
		const crossing = tracks.flatMap((track) =>
			own.includes(track.line) || !close(track.box, reach)
				? []
				: [
						{
							box: track.box,
							segments: track.segments.filter((segment) =>
								close(segment.box, reach),
							),
						},
					],
		);
		const found = bestSpot(line, nameWidth(text, line.max), (pill, lose) => {
			const probe = probeOf(pill);
			const touches = (box: Box) =>
				near(probe, box, (p) => distanceToBox(p, box), half + CLEAR);
			let cost = 3000 * stations.filter(touches).length;
			if (lose(cost)) return cost;
			for (const box of captions)
				if (touches(box)) {
					cost += 1000;
					if (lose(cost)) return cost;
				}
			for (const other of pills)
				if (
					near(
						probe,
						other.box,
						(p) => distanceToSegment(p, other.from, other.to),
						HEIGHT + CLEAR,
					)
				) {
					cost += 1000;
					if (lose(cost)) return cost;
				}
			for (const track of crossing)
				if (
					!apart(probe.box, track.box, reach) &&
					track.segments.some((segment) =>
						near(
							probe,
							segment.box,
							(p) => distanceToSegment(p, segment.from, segment.to),
							reach,
						),
					)
				) {
					cost += 60;
					if (lose(cost)) return cost;
				}
			return cost;
		});
		line.name = found ? { ...found.at, angle: found.angle, text } : null;
		if (found) placed.push(found.pill);
		return found?.cost ?? Number.POSITIVE_INFINITY;
	};
	const twins = new Map<string, MetroLine[]>();
	for (const line of named.keys()) {
		const key = `${line.from}\u0000${line.to}`;
		twins.set(key, [...(twins.get(key) ?? []), line]);
	}
	for (const group of twins.values()) {
		const before = placed.length;
		const costs = group.map((line) =>
			place(line, named.get(line) ?? "", [line]),
		);
		if (costs.every((cost) => cost < 1000)) continue;
		short.push({
			line: group[0] as MetroLine,
			need:
				group.reduce(
					(sum, line) => sum + nameWidth(named.get(line) ?? "", line.max),
					0,
				) +
				CLEAR * (group.length + 1),
		});
		if (group.length < 2) continue;
		const kept = placed.splice(before);
		const names = group.map((line) => line.name);
		for (const line of group) line.name = null;
		const [first] = group as [MetroLine, ...MetroLine[]];
		const joined = group.map((line) => named.get(line)).join(" / ");
		if (place(first, joined, group) <= Math.max(...costs)) continue;
		placed.splice(before);
		placed.push(...kept);
		group.forEach((line, index) => {
			line.name = names[index] ?? null;
		});
	}
	return short;
}

function bestSpot(
	line: MetroLine,
	width: number,
	cost: (pill: Pill, lose: (cost: number) => boolean) => number,
): { at: Point; angle: number; pill: Pill; cost: number } | null {
	const points = cutCorners(line.points, line.cuts);
	let best: { at: Point; angle: number; pill: Pill } | null = null;
	let bestCost = Number.POSITIVE_INFINITY;
	let travelled = 0;
	let longest: { at: Point; angle: number; pill: Pill; length: number } | null =
		null;
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1] as Point;
		const b = points[i] as Point;
		const length = Math.hypot(b.x - a.x, b.y - a.y);
		const ux = (b.x - a.x) / (length || 1);
		const uy = (b.y - a.y) / (length || 1);
		const angle = readableAngle(a, b);
		const spot = (along: number) => {
			const at = { x: a.x + ux * along, y: a.y + uy * along };
			const half = Math.max(0, width / 2 - HEIGHT / 2);
			const pill = pillOf(
				{ x: at.x - ux * half, y: at.y - uy * half },
				{ x: at.x + ux * half, y: at.y + uy * half },
			);
			return { at, angle, pill };
		};
		if (length > 0 && (!longest || length > longest.length))
			longest = { ...spot(length / 2), length };
		const margins: (readonly [number, number])[] = line.loop
			? [
					[CLEAR, 0],
					[0, TIGHT],
				]
			: [[CLEAR, 0]];
		for (const [margin, tight] of margins)
			for (
				let along = width / 2 + margin;
				along <= length - width / 2 - margin;
				along += STEP
			) {
				const worse = (paid: number) =>
					paid + tight + 0.05 * (travelled + along) >= bestCost;
				if (worse(0)) continue;
				const candidate = spot(along);
				const total =
					cost(candidate.pill, worse) + tight + 0.05 * (travelled + along);
				if (total < bestCost) {
					best = candidate;
					bestCost = total;
				}
			}
		travelled += length;
	}
	if (best) return { ...best, cost: bestCost };
	return longest
		? {
				at: longest.at,
				angle: longest.angle,
				pill: longest.pill,
				cost: 1000,
			}
		: null;
}

function pillOf(from: Point, to: Point): Pill {
	return { from, to, box: boxOf([from, to]) };
}

function trackOf(points: readonly Point[]): { box: Box; segments: Pill[] } {
	const segments: Pill[] = [];
	for (let i = 1; i < points.length; i++)
		segments.push(pillOf(points[i - 1] as Point, points[i] as Point));
	return { box: boxOf(points), segments };
}

function probeOf(pill: Pill): Probe {
	let points: Point[] | null = null;
	return {
		box: pill.box,
		points: () => {
			points ??= samplesOf(pill);
			return points;
		},
	};
}

function samplesOf(pill: Pill): Point[] {
	const length = Math.hypot(pill.to.x - pill.from.x, pill.to.y - pill.from.y);
	const count = Math.max(1, Math.ceil(length / 4));
	const points: Point[] = [];
	for (let i = 0; i <= count; i++) {
		const t = i / count;
		points.push({
			x: pill.from.x + (pill.to.x - pill.from.x) * t,
			y: pill.from.y + (pill.to.y - pill.from.y) * t,
		});
	}
	return points;
}

function near(
	probe: Probe,
	box: Box,
	distance: (p: Point) => number,
	limit: number,
): boolean {
	if (apart(probe.box, box, limit)) return false;
	return probe.points().some((p) => distance(p) < limit);
}
