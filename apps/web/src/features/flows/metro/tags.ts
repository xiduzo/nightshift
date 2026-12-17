import { labelSpot } from "./geometry";
import type { MetroStation, Point } from "./metro-model";

const SPLIT_MIN = 70;

type Box = { x0: number; y0: number; x1: number; y1: number };

const LABEL_WIDTH = 150;
const TAG_HALF = { x: 64, y: 12 };

export function labelBox(station: MetroStation): Box {
	const { x, y } = station.at;
	const beside =
		!station.onMain && station.row !== 0 && station.shape === "terminal";
	return beside
		? { x0: x - 12, y0: y - 12, x1: x + 14 + LABEL_WIDTH, y1: y + 22 }
		: { x0: x - 12, y0: y - 12, x1: x + 14 + LABEL_WIDTH, y1: y + 46 };
}

function clearOf(point: Point, boxes: readonly Box[]): boolean {
	return boxes.every(
		(box) =>
			point.x + TAG_HALF.x < box.x0 ||
			point.x - TAG_HALF.x > box.x1 ||
			point.y + TAG_HALF.y < box.y0 ||
			point.y - TAG_HALF.y > box.y1,
	);
}

export function splitSpot(
	points: readonly Point[],
	boxes: readonly Box[],
): Point | null {
	const spots: Point[] = [];
	for (let i = 1; i < points.length; i++) {
		const a = points[i - 1] as Point;
		const b = points[i] as Point;
		if (Math.hypot(b.x - a.x, b.y - a.y) < SPLIT_MIN) continue;
		for (const t of [0.5, 0.35, 0.65, 0.2, 0.8])
			spots.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
	}
	return (
		spots.find((spot) => clearOf(spot, boxes)) ?? spots[0] ?? labelSpot(points)
	);
}
