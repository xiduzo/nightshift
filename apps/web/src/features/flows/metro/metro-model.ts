import type { FlowEdge, FlowNode, OutcomeColor } from "@nightshift/flows";

export type MetroTraffic = {
	runs: number;
	edges: ReadonlyMap<string, number>;
	nodes: ReadonlyMap<string, number>;
	costs: ReadonlyMap<string, number>;
};

export type StationShape =
	| "start"
	| "end"
	| "stop"
	| "choice"
	| "ring"
	| "ghost";

export type Ghost = { from: string; outcome: string };

export type LineKind = "usual" | "fixing" | "you" | "ends";

export type Point = { x: number; y: number };

export type Box = { x0: number; y0: number; x1: number; y1: number };

export type Caption = {
	side: "above" | "below" | "right";
	align: "center" | "start";
	x: number;
};

export type MetroStation = {
	node: FlowNode;
	at: Point;
	col: number;
	row: number;
	shape: StationShape;
	onMain: boolean;
	visits: number | null;
	detail: string;
	span: Box;
	upright: boolean;
	caption: Caption;
	ghost: Ghost | null;
};

export type LineName = Point & { angle: number; text: string };

export type MetroLine = {
	id: string;
	from: string;
	to: string;
	edge: FlowEdge;
	kind: LineKind;
	color: OutcomeColor;
	points: Point[];
	cuts: number[];
	runs: number | null;
	width: number;
	name: LineName | null;
	max: number | null;
	length: number;
	loop: boolean;
	ghost: boolean;
};

export type MetroMap = {
	stations: MetroStation[];
	lines: MetroLine[];
	width: number;
	height: number;
};

export const METRO = {
	col: 190,
	row: 130,
	pad: 90,
	loopGap: 56,
	minWidth: 6,
	maxWidth: 14,
	turn: 14,
	seam: 2,
	stub: 30,
} as const;
