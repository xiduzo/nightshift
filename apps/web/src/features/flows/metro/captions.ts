import { readableAngle } from "./geometry";
import type {
	Box,
	Caption,
	LineName,
	MetroLine,
	MetroStation,
	Point,
} from "./metro-model";

const NAME_MIN = 56;
const CLEAR = 16;
const CAPTION_WIDTH = 150;

type Ends = { at: Point; next: Point }[];

export function endsAt(id: string, lines: readonly MetroLine[]): Ends {
	return lines.flatMap((line) => {
		const p = line.points;
		const ends: Ends = [];
		if (line.from === id) ends.push({ at: p[0] as Point, next: p[1] as Point });
		if (line.to === id)
			ends.push({ at: p.at(-1) as Point, next: p.at(-2) as Point });
		return ends;
	});
}

export function spanOf(at: Point, ends: Ends): Box {
	const points = ends.length > 0 ? ends.map((end) => end.at) : [at];
	const xs = points.map((p) => p.x);
	const ys = points.map((p) => p.y);
	return {
		x0: Math.min(...xs),
		y0: Math.min(...ys),
		x1: Math.max(...xs),
		y1: Math.max(...ys),
	};
}

export function captionOf(
	station: Pick<MetroStation, "span" | "shape" | "upright">,
	ends: Ends,
): Caption {
	const { span } = station;
	const centre = (span.x0 + span.x1) / 2;
	if (station.shape === "end" && !station.upright)
		return { side: "right", align: "start", x: span.x1 + 20 };
	const downs = ends.filter((end) => end.next.y > end.at.y + 1);
	const up = ends.some((end) => end.next.y < end.at.y - 1);
	if (downs.length > 0 && !up)
		return { side: "above", align: "center", x: centre };
	if (downs.length > 0)
		return {
			side: "below",
			align: "start",
			x: Math.max(...downs.map((end) => end.at.x)) + 18,
		};
	return { side: "below", align: "center", x: centre };
}

export function captionBox(station: MetroStation): Box {
	const { caption, span, at } = station;
	const x0 =
		caption.align === "start" ? caption.x : caption.x - CAPTION_WIDTH / 2;
	const x1 = x0 + CAPTION_WIDTH;
	if (caption.side === "right") return { x0, y0: at.y - 12, x1, y1: at.y + 12 };
	return caption.side === "above"
		? { x0, y0: span.y0 - 40, x1, y1: span.y0 }
		: { x0, y0: span.y1, x1, y1: span.y1 + 40 };
}

export function nameSpot(
	points: readonly Point[],
	text: string,
	boxes: readonly Box[],
): LineName | null {
	const spots: LineName[] = [];
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1] as Point;
		const b = points[i] as Point;
		if (Math.hypot(b.x - a.x, b.y - a.y) < NAME_MIN) continue;
		const angle = readableAngle(a, b);
		for (const t of [0.5, 0.3, 0.7])
			spots.push({
				x: a.x + (b.x - a.x) * t,
				y: a.y + (b.y - a.y) * t,
				angle,
				text,
			});
	}
	return spots.find((spot) => clearOf(spot, boxes)) ?? spots[0] ?? null;
}

function clearOf(point: Point, boxes: readonly Box[]): boolean {
	return boxes.every(
		(box) =>
			point.x < box.x0 - CLEAR ||
			point.x > box.x1 + CLEAR ||
			point.y < box.y0 - CLEAR ||
			point.y > box.y1 + CLEAR,
	);
}
