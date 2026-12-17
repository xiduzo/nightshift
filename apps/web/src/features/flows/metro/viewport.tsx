import {
	MiniMap,
	type MiniMapNodeProps,
	type Node,
	type NodeProps,
	ReactFlow,
	ReactFlowProvider,
} from "@xyflow/react";
import { createContext, type ReactNode, useContext, useMemo } from "react";
import { CanvasControls } from "../canvas";
import { chamfered } from "./geometry";
import type { MetroLine, MetroMap } from "./metro-model";

type DrawingNode = Node<{ drawing: ReactNode }, "drawing">;

type MiniLines = { map: MetroMap; colorOf: (line: MetroLine) => string };

const MiniLinesContext = createContext<MiniLines | null>(null);

const NODE_TYPES = { drawing: Drawing };

const FIT = { maxZoom: 1, padding: 0.08 };

export function MetroViewport({
	map,
	colorOf,
	children,
}: {
	map: MetroMap;
	colorOf: (line: MetroLine) => string;
	children: ReactNode;
}) {
	const nodes = useMemo<DrawingNode[]>(
		() => [
			{
				id: "drawing",
				type: "drawing",
				position: { x: 0, y: 0 },
				width: map.width,
				height: map.height,
				draggable: false,
				selectable: false,
				focusable: false,
				style: { pointerEvents: "all" },
				data: { drawing: children },
			},
		],
		[map.width, map.height, children],
	);
	const mini = useMemo(() => ({ map, colorOf }), [map, colorOf]);
	return (
		<ReactFlowProvider>
			<MiniLinesContext.Provider value={mini}>
				<ReactFlow
					nodes={nodes}
					nodeTypes={NODE_TYPES}
					nodesDraggable={false}
					nodesConnectable={false}
					elementsSelectable={false}
					zoomOnDoubleClick={false}
					fitView
					fitViewOptions={FIT}
					minZoom={0.2}
					maxZoom={2}
					proOptions={{ hideAttribution: true }}
					className="[--xy-background-color:transparent]"
					aria-label="Route map of this flow"
				>
					<CanvasControls fit={FIT} />
					<MiniMap<DrawingNode>
						pannable
						zoomable
						ariaLabel="Mini map"
						className="m-3! hidden overflow-hidden rounded-lg border shadow-xs lg:block"
						style={{ width: 200, height: 120 }}
						nodeComponent={MiniDrawing}
					/>
				</ReactFlow>
			</MiniLinesContext.Provider>
		</ReactFlowProvider>
	);
}

function Drawing({ data, width, height }: NodeProps<DrawingNode>) {
	return (
		<div
			className="relative cursor-grab active:cursor-grabbing"
			style={{ width, height }}
		>
			{data.drawing}
		</div>
	);
}

function MiniDrawing({ x, y, width, height }: MiniMapNodeProps) {
	const mini = useContext(MiniLinesContext);
	if (!mini) return null;
	const scale = width / mini.map.width;
	return (
		<g
			transform={`translate(${x}, ${y}) scale(${scale}, ${height / mini.map.height})`}
		>
			{mini.map.lines.map((line) => (
				<path
					key={line.id}
					d={chamfered(line.points, line.cuts)}
					fill="none"
					stroke={mini.colorOf(line)}
					strokeWidth={line.width * 2.5}
					strokeLinecap="round"
					strokeLinejoin="round"
				/>
			))}
			{mini.map.stations.map((station) => (
				<circle
					key={station.node.id}
					cx={station.at.x}
					cy={station.at.y}
					r={9}
					fill="var(--foreground)"
				/>
			))}
		</g>
	);
}
