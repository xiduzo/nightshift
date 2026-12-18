import {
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

type Pill = { from: Point; to: Point };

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
	const place = (
		line: MetroLine,
		text: string,
		own: readonly MetroLine[],
	): number => {
		const half = HEIGHT / 2;
		const found = bestSpot(line, nameWidth(text, line.max), (pill) => {
			const touches = (box: Box) =>
				near(pill, (p) => distanceToBox(p, box), half + CLEAR);
			const onStation = taken.stations.filter(touches).length;
			const hits =
				taken.captions.filter(touches).length +
				placed.filter((other) =>
					near(
						pill,
						(p) => distanceToSegment(p, other.from, other.to),
						HEIGHT + CLEAR,
					),
				).length;
			const crossed = lines.filter(
				(other) =>
					!own.includes(other) &&
					other.points.some((b, i) => {
						const a = other.points[i - 1];
						return (
							a !== undefined &&
							near(
								pill,
								(p) => distanceToSegment(p, a, b),
								half + METRO.line / 2,
							)
						);
					}),
			).length;
			return 3000 * onStation + 1000 * hits + 60 * crossed;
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
	cost: (pill: Pill) => number,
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
			const pill = {
				from: { x: at.x - ux * half, y: at.y - uy * half },
				to: { x: at.x + ux * half, y: at.y + uy * half },
			};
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
				const candidate = spot(along);
				const total = cost(candidate.pill) + tight + 0.05 * (travelled + along);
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

function near(
	pill: Pill,
	distance: (p: Point) => number,
	limit: number,
): boolean {
	const length = Math.hypot(pill.to.x - pill.from.x, pill.to.y - pill.from.y);
	const count = Math.max(1, Math.ceil(length / 4));
	for (let i = 0; i <= count; i++) {
		const t = i / count;
		const p = {
			x: pill.from.x + (pill.to.x - pill.from.x) * t,
			y: pill.from.y + (pill.to.y - pill.from.y) * t,
		};
		if (distance(p) < limit) return true;
	}
	return false;
}
