import { METRO, type MetroLine, type Point } from "./metro-model";

type Track = {
	line: MetroLine;
	end: "from" | "to";
	heading: number;
	outer: number;
};

export function separate(lines: MetroLine[]): void {
	const columns = new Map<number, Track[]>();
	const add = (x: number, track: Track) => {
		const tracks = columns.get(x);
		if (tracks) tracks.push(track);
		else columns.set(x, [track]);
	};
	for (const line of lines) {
		const [a, b, c, d] = line.points;
		if (line.loop && a && b && c && d && line.points.length === 4) {
			const outer = Math.abs(b.y);
			add(a.x, { line, end: "from", heading: Math.sign(c.x - a.x), outer });
			add(d.x, { line, end: "to", heading: Math.sign(a.x - d.x), outer });
		} else if (a && b && line.points.length === 2 && a.x === b.x) {
			add(a.x, {
				line,
				end: "from",
				heading: 0,
				outer: Math.abs(b.y - a.y),
			});
		}
	}
	for (const [, tracks] of columns) {
		const shared = tracks.filter((track) =>
			tracks.some((other) => other !== track && overlaps(track, other)),
		);
		if (shared.length < 2) continue;
		shared.sort(trackOrder);
		const gap =
			METRO.track + Math.max(...shared.map((track) => track.line.width));
		shared.forEach((track, index) => {
			const dx = (index - (shared.length - 1) / 2) * gap;
			const at = track.line.points;
			const ids =
				track.line.points.length === 2
					? [0, 1]
					: track.end === "from"
						? [0, 1]
						: [2, 3];
			for (const i of ids) {
				const point = at[i] as Point;
				at[i] = { x: point.x + dx, y: point.y };
			}
			if (track.line.label && track.line.points.length === 2)
				track.line.label = { ...track.line.label, x: track.line.label.x + dx };
		});
	}
}

function span(track: Track): [number, number] {
	const points = track.line.points;
	const ends =
		points.length === 2 || track.end === "from"
			? [points[0], points[1]]
			: [points[2], points[3]];
	const ys = ends.map((point) => (point as Point).y);
	return [Math.min(...ys), Math.max(...ys)];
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
	return a.end === b.end ? 0 : a.end === "from" ? -1 : 1;
}
