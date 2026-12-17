import type { FlowEdge, FlowNode } from "@nightshift/flows";

export type MetroTraffic = {
	runs: number;
	edges: ReadonlyMap<string, number>;
	nodes: ReadonlyMap<string, number>;
};

export type StationShape = "stop" | "choice" | "terminal";

export type LineKind = "main" | "side" | "attention" | "failure" | "spur";

export type Point = { x: number; y: number };

export type MetroStation = {
	node: FlowNode;
	at: Point;
	col: number;
	row: number;
	shape: StationShape;
	onMain: boolean;
	visits: number | null;
};

export type MetroLine = {
	id: string;
	from: string;
	to: string;
	edges: FlowEdge[];
	kind: LineKind;
	points: Point[];
	runs: number | null;
	width: number;
	label: Point | null;
	tag: LineTag | null;
	max: number | null;
	arrows: Arrow[];
	loop: boolean;
};

export type LineTag = "to" | "back";

export type Arrow = Point & { angle: number };

export type MetroMap = {
	stations: MetroStation[];
	lines: MetroLine[];
	width: number;
	height: number;
};

export const METRO = {
	col: 190,
	row: 110,
	pad: 72,
	loopGap: 50,
	minWidth: 3,
	maxWidth: 12,
	turn: 14,
	track: 8,
} as const;
