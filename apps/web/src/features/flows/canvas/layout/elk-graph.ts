import type {
	ElkExtendedEdge,
	ElkNode,
	LayoutOptions,
} from "elkjs/lib/elk-api.js";
import type { LayoutEdge, LayoutGraph, LayoutNode, Size } from "./layout-graph";
import { sectionNodeId } from "./layout-graph";

export type ElkLayout = (graph: ElkNode) => Promise<ElkNode>;

export const SECTION_PADDING = {
	top: 48,
	right: 24,
	bottom: 24,
	left: 24,
} as const;

export type Direction = "right" | "down" | "wrapped";

const BASE_OPTIONS: LayoutOptions = {
	"elk.algorithm": "layered",
	"elk.edgeRouting": "ORTHOGONAL",
	"elk.layered.cycleBreaking.strategy": "MODEL_ORDER",
	"elk.layered.feedbackEdges": "true",
	"elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
	"elk.spacing.nodeNode": "64",
	"elk.layered.spacing.nodeNodeBetweenLayers": "96",
	"elk.spacing.edgeNode": "24",
	"elk.layered.spacing.edgeNodeBetweenLayers": "24",
	"elk.spacing.edgeEdge": "16",
	"elk.layered.spacing.edgeEdgeBetweenLayers": "16",
	"elk.spacing.edgeLabel": "4",
	"elk.json.shapeCoords": "ROOT",
	"elk.json.edgeCoords": "ROOT",
};

const GROUP_OPTIONS: LayoutOptions = {
	...BASE_OPTIONS,
	"elk.direction": "RIGHT",
	"elk.hierarchyHandling": "SEPARATE_CHILDREN",
	"elk.portConstraints": "FIXED_SIDE",
	"elk.padding": `[top=${SECTION_PADDING.top},left=${SECTION_PADDING.left},bottom=${SECTION_PADDING.bottom},right=${SECTION_PADDING.right}]`,
};

export function candidateOptions(
	direction: Direction,
	viewport: Size | undefined,
): LayoutOptions {
	if (direction === "down") return { "elk.direction": "DOWN" };
	if (direction === "right") return { "elk.direction": "RIGHT" };
	return {
		"elk.direction": "RIGHT",
		"elk.layered.wrapping.strategy": "MULTI_EDGE",
		"elk.aspectRatio": String(
			viewport ? viewport.width / viewport.height : 16 / 9,
		),
		"elk.layered.wrapping.additionalEdgeSpacing": "24",
	};
}

type Piece = {
	id: string;
	group?: string;
	source: string;
	target: string;
	back?: boolean;
	label?: LayoutEdge["label"];
};

export function splitEdges(graph: LayoutGraph) {
	const groupOf = new Map<string, string>();
	for (const group of graph.groups ?? []) {
		for (const id of group.nodes) groupOf.set(id, group.id);
	}
	const pieces = new Map<string, Piece>();
	const framePorts = new Map<string, { id: string; side: "WEST" | "EAST" }[]>();
	const joins = new Map<string, string[]>();
	const through = (
		group: string,
		handle: string,
		side: "WEST" | "EAST",
	): { port: string; piece: string } => {
		const port = `${sectionNodeId(group)}\u0000${side === "WEST" ? "in" : "out"}\u0000${handle}`;
		const piece = `${port}\u0000piece`;
		if (!pieces.has(piece)) {
			const list = framePorts.get(group) ?? [];
			list.push({ id: port, side });
			framePorts.set(group, list);
			pieces.set(
				piece,
				side === "EAST"
					? { id: piece, group, source: handle, target: port }
					: { id: piece, group, source: port, target: handle },
			);
		}
		return { port, piece };
	};

	for (const edge of graph.edges) {
		const source = edge.sourcePort ?? edge.source;
		const target = edge.targetPort ?? edge.target;
		const from = groupOf.get(edge.source);
		const to = groupOf.get(edge.target);
		const whole = { back: edge.back, label: edge.label };
		if (from === to) {
			pieces.set(edge.id, {
				id: edge.id,
				group: from,
				source,
				target,
				...whole,
			});
			joins.set(edge.id, [edge.id]);
			continue;
		}
		const out = from ? through(from, source, "EAST") : undefined;
		const into = to ? through(to, target, "WEST") : undefined;
		pieces.set(edge.id, {
			id: edge.id,
			source: out?.port ?? source,
			target: into?.port ?? target,
			...whole,
		});
		joins.set(
			edge.id,
			[out?.piece, edge.id, into?.piece].filter(
				(id): id is string => id !== undefined,
			),
		);
	}
	return { pieces: [...pieces.values()], framePorts, joins };
}

function elkEdge(piece: Piece): ElkExtendedEdge {
	return {
		id: piece.id,
		sources: [piece.back ? piece.target : piece.source],
		targets: [piece.back ? piece.source : piece.target],
		labels: piece.label
			? [
					{
						text: piece.label.text,
						width: piece.label.width,
						height: piece.label.height,
					},
				]
			: undefined,
	};
}

function elkNode(node: LayoutNode): ElkNode {
	return {
		id: node.id,
		width: node.width,
		height: node.height,
		layoutOptions: { "elk.portConstraints": "FIXED_POS" },
		ports: node.ports.map((port) => ({
			id: port.id,
			x: port.x,
			y: port.y,
			width: 0,
			height: 0,
			layoutOptions: { "elk.port.side": port.side },
		})),
	};
}

export function elkGraph(
	graph: LayoutGraph,
	options: LayoutOptions = {},
): ElkNode {
	const { pieces, framePorts } = splitEdges(graph);
	const groupOf = new Map<string, string>();
	const frames = new Map<string, ElkNode>();
	for (const group of graph.groups ?? []) {
		for (const id of group.nodes) groupOf.set(id, group.id);
		frames.set(group.id, {
			id: sectionNodeId(group.id),
			layoutOptions: GROUP_OPTIONS,
			ports: (framePorts.get(group.id) ?? []).map((port) => ({
				id: port.id,
				width: 0,
				height: 0,
				layoutOptions: { "elk.port.side": port.side },
			})),
			children: [],
			edges: [],
		});
	}
	const children: ElkNode[] = [];
	for (const node of graph.nodes) {
		const group = groupOf.get(node.id);
		const frame = group ? frames.get(group) : undefined;
		if (!frame) {
			children.push(elkNode(node));
			continue;
		}
		if (frame.children?.length === 0) children.push(frame);
		frame.children?.push(elkNode(node));
	}
	const edges: ElkExtendedEdge[] = [];
	for (const piece of pieces) {
		const frame = piece.group ? frames.get(piece.group) : undefined;
		(frame ? (frame.edges ?? []) : edges).push(elkEdge(piece));
	}
	return {
		id: "root",
		layoutOptions: { ...BASE_OPTIONS, ...options },
		children,
		edges,
	};
}
