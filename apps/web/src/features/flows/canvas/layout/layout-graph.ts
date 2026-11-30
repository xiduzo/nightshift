import {
	type Flow,
	type FlowSection,
	nodeOutcomes,
	sectionBoundary,
} from "@nightshift/flows";
import type { Point } from "../edges";
import {
	groupEdges,
	groupSegments,
	labelAtRest,
	labelText,
	segmentIndex,
} from "../edges";

export type Size = { width: number; height: number };
export type Box = Size & Point;

export type NodeHandles = {
	input?: Point;
	outcomes: Record<string, Point>;
};

const FALLBACK_WIDTH = 224;
const FALLBACK_HEIGHT = 120;
const INPUT_Y = 26;
const ROW_HEIGHT = 20;
const ROWS_BOTTOM = 5;

const FOLDED_WIDTH = 256;
const FOLDED_HEADER = 64;

const LABEL_CHAR = 6.7;
const LABEL_PADDING = 18;
const LABEL_HEIGHT = 20;

export type LayoutGraph = {
	nodes: LayoutNode[];
	edges: LayoutEdge[];
	groups?: LayoutGroup[];
};

export type LayoutNode = Size & {
	id: string;
	ports: LayoutPort[];
};

export type LayoutPort = Point & { id: string; side: "WEST" | "EAST" };

export type LayoutEdge = {
	id: string;
	source: string;
	sourcePort?: string;
	target: string;
	targetPort?: string;
	label?: Size & { text: string };
	back?: boolean;
};

export type LayoutGroup = {
	id: string;
	nodes: string[];
};

export const sectionNodeId = (id: string) => `section:${id}`;

export function walk(flow: Flow) {
	const ids = new Set(flow.nodes.map((node) => node.id));
	const byFrom = new Map<string, Flow["edges"]>();
	for (const edge of flow.edges) {
		if (!ids.has(edge.from) || !ids.has(edge.to)) continue;
		const list = byFrom.get(edge.from);
		if (list) list.push(edge);
		else byFrom.set(edge.from, [edge]);
	}
	const outgoing = new Map<string, Flow["edges"]>();
	for (const node of flow.nodes) {
		const rank = nodeOutcomes(node);
		const edges = byFrom.get(node.id);
		outgoing.set(
			node.id,
			edges
				? [...edges].sort(
						(a, b) => rank.indexOf(a.outcome) - rank.indexOf(b.outcome),
					)
				: [],
		);
	}

	const seen = new Set<string>();
	const onPath = new Set<string>();
	const finished: string[] = [];
	const back = new Set<string>();
	const visit = (id: string) => {
		seen.add(id);
		onPath.add(id);
		for (const edge of outgoing.get(id) ?? []) {
			if (onPath.has(edge.to)) back.add(edge.id);
			else if (!seen.has(edge.to)) visit(edge.to);
		}
		onPath.delete(id);
		finished.push(id);
	};
	if (ids.has(flow.start)) visit(flow.start);
	for (const node of flow.nodes) if (!seen.has(node.id)) visit(node.id);
	return { order: finished.reverse(), back };
}

export function layoutSections(flow: Flow): FlowSection[] {
	const known = new Set(flow.nodes.map((node) => node.id));
	const taken = new Set<string>();
	return (flow.sections ?? []).filter((section) => {
		const ids = [...new Set(section.nodes)];
		if (ids.length === 0) return false;
		if (ids.some((id) => !known.has(id) || taken.has(id))) return false;
		for (const id of ids) taken.add(id);
		return true;
	});
}

const inputPort = (node: string) => `${node}\u0000in`;
const outcomePort = (node: string, outcome: string) =>
	`${node}\u0000out\u0000${outcome}`;

function rowPorts(
	node: string,
	size: Size,
	input: Point | undefined,
	outcomes: { id: string; at?: Point }[],
): LayoutPort[] {
	return [
		{ id: inputPort(node), side: "WEST", ...(input ?? { x: 0, y: INPUT_Y }) },
		...outcomes.map(
			({ id, at }, index): LayoutPort => ({
				id,
				side: "EAST",
				...(at ?? {
					x: size.width,
					y:
						size.height -
						ROWS_BOTTOM -
						(outcomes.length - index) * ROW_HEIGHT +
						ROW_HEIGHT / 2,
				}),
			}),
		),
	];
}

export type FlowGraphOptions = {
	sizes?: Record<string, Size>;
	handles?: Record<string, NodeHandles>;
	folded?: ReadonlySet<string>;
	sectionSizes?: Record<string, Size>;
	sectionHandles?: Record<string, NodeHandles>;
};

export function flowGraph(
	flow: Flow,
	{
		sizes = {},
		handles = {},
		folded = new Set(),
		sectionSizes = {},
		sectionHandles = {},
	}: FlowGraphOptions = {},
): LayoutGraph {
	const byId = new Map(flow.nodes.map((node) => [node.id, node]));
	const sections = layoutSections(flow);
	const foldedOf = new Map<string, FlowSection>();
	for (const section of sections) {
		if (!folded.has(section.id)) continue;
		for (const id of section.nodes) foldedOf.set(id, section);
	}

	const ports = new Set<string>();
	const exitPort = new Map<string, string>();
	const { order, back } = walk(flow);
	const nodes: LayoutNode[] = [];
	for (const id of order) {
		const section = foldedOf.get(id);
		if (section) {
			const box = sectionNodeId(section.id);
			if (ports.has(inputPort(box))) continue;
			const measured = sectionHandles[section.id];
			const exits = sectionBoundary(flow, section.nodes).outgoing;
			const size = sectionSizes[section.id] ?? {
				width: FOLDED_WIDTH,
				height: FOLDED_HEADER + exits.length * ROW_HEIGHT + ROWS_BOTTOM,
			};
			const boxPorts = rowPorts(
				box,
				size,
				measured?.input,
				exits.map((exit) => {
					const port = outcomePort(box, exit.label);
					exitPort.set(outcomePort(exit.from, exit.outcome), port);
					return { id: port, at: measured?.outcomes[exit.label] };
				}),
			);
			for (const port of boxPorts) ports.add(port.id);
			nodes.push({ id: box, ...size, ports: boxPorts });
			continue;
		}
		const node = byId.get(id) as Flow["nodes"][number];
		const size = {
			width: sizes[id]?.width ?? FALLBACK_WIDTH,
			height: sizes[id]?.height ?? FALLBACK_HEIGHT,
		};
		const measured = handles[id];
		const nodePorts = rowPorts(
			id,
			size,
			measured?.input,
			[...new Set(nodeOutcomes(node))].map((outcome) => ({
				id: outcomePort(id, outcome),
				at: measured?.outcomes[outcome],
			})),
		);
		for (const port of nodePorts) ports.add(port.id);
		nodes.push({ id, ...size, ports: nodePorts });
	}

	const indexed = segmentIndex(flow);
	const edges = groupEdges(flow).flatMap((group): LayoutEdge[] => {
		const from = foldedOf.get(group.from);
		const to = foldedOf.get(group.to);
		if (from && from === to) return [];
		const segments = groupSegments(flow, group, indexed);
		const text = labelText(segments);
		const port = outcomePort(group.from, group.edges[0]?.outcome ?? "");
		const sourcePort = from ? exitPort.get(port) : port;
		return [
			{
				id: group.key,
				source: from ? sectionNodeId(from.id) : group.from,
				sourcePort:
					sourcePort && ports.has(sourcePort) ? sourcePort : undefined,
				target: to ? sectionNodeId(to.id) : group.to,
				targetPort: inputPort(to ? sectionNodeId(to.id) : group.to),
				back: group.edges.some((edge) => back.has(edge.id)),
				label: labelAtRest(segments)
					? {
							text,
							width: Math.ceil(text.length * LABEL_CHAR + LABEL_PADDING),
							height: LABEL_HEIGHT,
						}
					: undefined,
			},
		];
	});

	const groups = sections
		.filter((section) => !folded.has(section.id))
		.map((section): LayoutGroup => {
			const members = new Set(section.nodes);
			return { id: section.id, nodes: order.filter((id) => members.has(id)) };
		});
	return groups.length > 0 ? { nodes, edges, groups } : { nodes, edges };
}
