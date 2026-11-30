import {
	type Flow,
	moveNodes,
	sectionBoundary,
	sectionLevel,
} from "@nightshift/flows";
import type { EdgeRoute, Point } from "../edges";
import type { Direction, ElkLayout } from "./elk-graph";
import { layoutBest } from "./layout-best";
import type { Box, FlowGraphOptions, Size } from "./layout-graph";
import { flowGraph, layoutSections, sectionNodeId } from "./layout-graph";

const GRID = 8;

export type SectionBox = Box & { folded: boolean };

export type LayoutFlowOptions = FlowGraphOptions & {
	layout: ElkLayout;
	viewport?: Size;
};

export type LaidLevel = {
	flow: Flow;
	routes: Map<string, EdgeRoute>;
};

export type LaidFlow = {
	flow: Flow;
	routes: Map<string, EdgeRoute>;
	inside: LaidLevel[];
	direction?: Direction;
	sections: Map<string, SectionBox>;
};

const snap = (value: number) => Math.round(value / GRID) * GRID;
const floorGrid = (value: number) => Math.floor(value / GRID) * GRID;
const ceilGrid = (value: number) => Math.ceil(value / GRID) * GRID;

export async function layoutFlow(
	flow: Flow,
	{ layout, viewport, ...options }: LayoutFlowOptions,
): Promise<LaidFlow> {
	if (flow.nodes.length === 0) {
		return { flow, routes: new Map(), inside: [], sections: new Map() };
	}
	const level = sectionLevel(flow, null);
	const { boxes, routes, direction } = await layoutBest(
		layout,
		flowGraph(level, options),
		viewport,
	);

	const at = new Map<string, Point>();
	const inside: LaidLevel[] = [];
	const sections = new Map<string, SectionBox>();
	for (const section of layoutSections(level)) {
		const box = boxes.get(sectionNodeId(section.id));
		if (!box) continue;
		const folded = options.folded?.has(section.id) ?? false;
		if (folded) {
			const laid = await layoutInside(layout, flow, section.id, options);
			const shift = { x: snap(box.x), y: snap(box.y) };
			for (const [id, member] of laid.at) {
				at.set(id, { x: shift.x + member.x, y: shift.y + member.y });
			}
			for (const each of laid.levels) inside.push(moveLevel(each, shift));
			sections.set(section.id, {
				x: snap(box.x),
				y: snap(box.y),
				width: box.width,
				height: box.height,
				folded,
			});
			continue;
		}
		const x = floorGrid(box.x);
		const y = floorGrid(box.y);
		sections.set(section.id, {
			x,
			y,
			width: ceilGrid(box.x + box.width) - x,
			height: ceilGrid(box.y + box.height) - y,
			folded,
		});
	}
	for (const node of flow.nodes) {
		const box = boxes.get(node.id);
		if (box && !at.has(node.id))
			at.set(node.id, { x: snap(box.x), y: snap(box.y) });
	}

	return { flow: moveNodes(flow, at), routes, inside, direction, sections };
}

async function layoutInside(
	layout: ElkLayout,
	flow: Flow,
	sectionId: string,
	{ sizes, handles }: FlowGraphOptions,
): Promise<{ at: Map<string, Point>; levels: LaidLevel[] }> {
	const part = sectionLevel(flow, sectionId);
	const members = part.nodes.map((node) => node.id);
	const graph = flowGraph(
		{
			...part,
			start: sectionBoundary(flow, members).entry ?? members[0] ?? "",
		},
		{
			sizes,
			handles,
			folded: new Set((part.sections ?? []).map((inner) => inner.id)),
		},
	);
	const laid = await layoutBest(layout, graph);
	const at = new Map<string, Point>();
	const levels: LaidLevel[] = [{ flow: part, routes: laid.routes }];
	for (const inner of layoutSections(part)) {
		const box = laid.boxes.get(sectionNodeId(inner.id));
		if (!box) continue;
		const deeper = await layoutInside(layout, flow, inner.id, {
			sizes,
			handles,
		});
		const shift = { x: snap(box.x), y: snap(box.y) };
		for (const [id, member] of deeper.at) {
			at.set(id, { x: shift.x + member.x, y: shift.y + member.y });
		}
		for (const each of deeper.levels) levels.push(moveLevel(each, shift));
	}
	for (const id of members) {
		const box = laid.boxes.get(id);
		if (box && !at.has(id)) at.set(id, { x: snap(box.x), y: snap(box.y) });
	}
	return { at, levels };
}

function moveLevel(level: LaidLevel, by: Point): LaidLevel {
	return {
		flow: level.flow,
		routes: new Map(
			[...level.routes].map(([key, route]) => [key, moveRoute(route, by)]),
		),
	};
}

function moveRoute(route: EdgeRoute, by: Point): EdgeRoute {
	const move = (point: Point) => ({ x: point.x + by.x, y: point.y + by.y });
	return {
		points: route.points.map(move),
		label: route.label ? move(route.label) : undefined,
	};
}
