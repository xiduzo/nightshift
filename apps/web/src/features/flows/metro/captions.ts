import type { FlowNode } from "@nightshift/flows";
import { formatCost } from "@/shared/format";
import { nodeMeta } from "../node-kinds";
import { cutCorners, grow, segmentHitsBox } from "./geometry";
import type {
	Box,
	Caption,
	MetroLine,
	MetroStation,
	Point,
} from "./metro-model";

export const PILL = 12;
const GAP = 6;
const HEIGHT = 20;
const DETAIL_HEIGHT = 16;
const CHAR = 8;
const DETAIL_CHAR = 6.6;
const CLEAR = 4;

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

export type CaptionText = { name: string; detail: string };

export function captionOf(
	station: Pick<MetroStation, "span" | "shape" | "upright" | "at">,
	text: CaptionText,
	ends: Ends,
	lines: readonly MetroLine[],
	taken: readonly Box[],
): Caption {
	const choices = captionChoices(station, ends);
	let best = choices[0] as Caption;
	let bestCost = Number.POSITIVE_INFINITY;
	choices.forEach((caption, rank) => {
		const box = captionBox({ ...station, caption }, text);
		const crossed = lines.filter((line) => {
			const points = cutCorners(line.points, line.cuts);
			const grown = grow(box, CLEAR + line.width / 2);
			return points.some((b, i) => {
				const a = points[i - 1];
				return a !== undefined && segmentHitsBox(a, b, grown);
			});
		}).length;
		const covers = taken.filter((other) =>
			meets(grow(box, CLEAR), other),
		).length;
		const cost = 100 * crossed + 1000 * covers + rank;
		if (cost < bestCost) {
			best = caption;
			bestCost = cost;
		}
	});
	return best;
}

function captionChoices(
	station: Pick<MetroStation, "span" | "shape" | "upright">,
	ends: Ends,
): Caption[] {
	const { span } = station;
	const centre = (span.x0 + span.x1) / 2;
	const below: Caption = { side: "below", align: "center", x: centre };
	const above: Caption = { side: "above", align: "center", x: centre };
	const right: Caption = { side: "right", align: "start", x: span.x1 + 20 };
	const besideRight = (side: "above" | "below"): Caption => ({
		side,
		align: "start",
		x: span.x1 + PILL + GAP,
	});
	if (station.shape === "end" && !station.upright) return [right, below, above];
	const downs = ends.filter((end) => end.next.y > end.at.y + 1);
	const up = ends.some((end) => end.next.y < end.at.y - 1);
	const first = downs.length > 0 && !up ? above : below;
	return [
		first,
		first === above ? below : above,
		besideRight("below"),
		besideRight("above"),
		right,
	];
}

function captionWidth({ name, detail }: CaptionText): number {
	return Math.max(name.length * CHAR, detail.length * DETAIL_CHAR);
}

export function captionBox(
	station: Pick<MetroStation, "caption" | "span" | "at">,
	text: CaptionText,
): Box {
	const { caption, span, at } = station;
	const width = captionWidth(text);
	const height = text.detail ? HEIGHT + DETAIL_HEIGHT : HEIGHT;
	const x0 = caption.align === "start" ? caption.x : caption.x - width / 2;
	const x1 = x0 + width;
	if (caption.side === "right")
		return { x0, y0: at.y - height / 2, x1, y1: at.y + height / 2 };
	return caption.side === "above"
		? { x0, y0: span.y0 - PILL - GAP - height, x1, y1: span.y0 - PILL - GAP }
		: { x0, y0: span.y1 + PILL + GAP, x1, y1: span.y1 + PILL + GAP + height };
}

function meets(a: Box, b: Box): boolean {
	return a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
}

export function captionDetail(
	node: FlowNode,
	visits: number | null,
	cost: number | undefined,
): string {
	return [
		nodeMeta(node).label,
		visits === null ? null : `${visits}×`,
		cost !== undefined && cost >= 0.01 ? formatCost(cost) : null,
	]
		.filter((part): part is string => part !== null)
		.join(" · ");
}
