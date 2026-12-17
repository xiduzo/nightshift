import { METRO, type MetroLine, type Point } from "./metro-model";

type Axis = "x" | "y";

type Track = {
	line: MetroLine;
	axis: Axis;
	at: [number, number];
	heading: number;
	outer: number;
	end: "from" | "to";
};

export function separate(lines: readonly MetroLine[]): void {
	const corridors = new Map<string, Track[]>();
	for (const track of lines.flatMap(tracksOf)) {
		const point = track.line.points[track.at[0]] as Point;
		const key = `${track.axis}:${point[track.axis]}`;
		const corridor = corridors.get(key);
		if (corridor) corridor.push(track);
		else corridors.set(key, [track]);
	}
	for (const tracks of corridors.values()) {
		const shared = tracks.filter((track) =>
			tracks.some((other) => other !== track && overlaps(track, other)),
		);
		if (shared.length < 2) continue;
		shared.sort(trackOrder);
		const gap = bandGap(shared.map((track) => track.line));
		shared.forEach((track, index) => {
			const offset = (index - (shared.length - 1) / 2) * gap;
			for (const i of track.at) {
				const point = track.line.points[i] as Point;
				track.line.points[i] = {
					...point,
					[track.axis]: point[track.axis] + offset,
				};
			}
		});
	}
}

export function bandGap(lines: readonly MetroLine[]): number {
	return METRO.track + Math.max(METRO.minWidth, ...lines.map((l) => l.width));
}

function along(a: Point, b: Point): Axis | null {
	if (a.x === b.x && a.y !== b.y) return "x";
	if (a.y === b.y && a.x !== b.x) return "y";
	return null;
}

function tracksOf(line: MetroLine): Track[] {
	const p = line.points;
	const n = p.length;
	const point = (i: number) => p[i] as Point;
	const other = (axis: Axis): Axis => (axis === "x" ? "y" : "x");
	const first = along(point(0), point(1));
	if (n === 2)
		return first
			? [
					{
						line,
						axis: first,
						at: [0, 1],
						heading: 0,
						outer: Math.abs(point(1)[other(first)] - point(0)[other(first)]),
						end: "from",
					},
				]
			: [];
	const tracks: Track[] = [];
	if (first) {
		tracks.push({
			line,
			axis: first,
			at: [0, 1],
			heading: Math.sign(point(2)[first] - point(1)[first]),
			outer: Math.abs(point(first === "x" ? 1 : 2).y),
			end: "from",
		});
	}
	const last = along(point(n - 2), point(n - 1));
	if (last) {
		tracks.push({
			line,
			axis: last,
			at: [n - 2, n - 1],
			heading: Math.sign(point(n - 3)[last] - point(n - 2)[last]),
			outer: Math.abs(point(last === "x" ? n - 2 : n - 3).y),
			end: "to",
		});
	}
	return tracks;
}

function span(track: Track): [number, number] {
	const along = track.axis === "x" ? "y" : "x";
	const values = track.at.map((i) => (track.line.points[i] as Point)[along]);
	return [Math.min(...values), Math.max(...values)];
}

function overlaps(a: Track, b: Track): boolean {
	const [a0, a1] = span(a);
	const [b0, b1] = span(b);
	return Math.min(a1, b1) - Math.max(a0, b0) > 1;
}

function trackOrder(a: Track, b: Track): number {
	const side = (track: Track) =>
		track.heading < 0 ? 0 : track.heading > 0 ? 2 : 1;
	if (side(a) !== side(b)) return side(a) - side(b);
	if (a.heading < 0) return a.outer - b.outer;
	if (a.heading > 0) return b.outer - a.outer;
	if (a.outer !== b.outer) return a.outer - b.outer;
	return a.end === b.end ? 0 : a.end === "from" ? -1 : 1;
}
