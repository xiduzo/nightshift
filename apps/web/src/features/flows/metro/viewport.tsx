import {
	MiniMap,
	type MiniMapNodeProps,
	type Node,
	type NodeProps,
	ReactFlow,
	ReactFlowProvider,
	useReactFlow,
	useStore,
} from "@xyflow/react";
import {
	createContext,
	memo,
	type ReactNode,
	useContext,
	useEffect,
	useMemo,
	useRef,
} from "react";
import { chamfered } from "./geometry";
import { LineShader } from "./line-shader";
import type { ShaderLine } from "./line-strips";
import { MapControls } from "./map-controls";
import {
	METRO,
	type MetroLine,
	type MetroMap,
	type Point,
} from "./metro-model";

type DrawingNode = Node<{ drawing: ReactNode }, "drawing">;

type MiniLines = { map: MetroMap; colorOf: (line: MetroLine) => string };

const MiniLinesContext = createContext<MiniLines | null>(null);

const NODE_TYPES = { drawing: Drawing };

const MiniDrawingMemo = memo(MiniDrawing);

const FIT = { maxZoom: 1, padding: 0.08 };
const FOCUS_ZOOM = 1.2;
const GLIDE_MS = 500;

function easeInOutCubic(t: number): number {
	return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

const GLIDE = {
	duration: GLIDE_MS,
	ease: easeInOutCubic,
	interpolate: "linear",
} as const;

export function MetroViewport({
	map,
	colorOf,
	focus,
	cover,
	shader,
	children,
}: {
	shader?: { lines: readonly ShaderLine[]; still: boolean; resting: boolean };
	map: MetroMap;
	colorOf: (line: MetroLine) => string;
	focus: Point | null;
	cover: number;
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
				{shader ? (
					<LineShader
						lines={shader.lines}
						still={shader.still}
						resting={shader.resting}
					/>
				) : null}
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
					className="[--xy-background-color:transparent]!"
					aria-label="Route map of this flow"
				>
					<MapControls fit={FIT} />
					<FocusOn x={focus?.x ?? null} y={focus?.y ?? null} cover={cover} />
					<MiniMap<DrawingNode>
						position="top-left"
						pannable
						zoomable
						ariaLabel="Mini map"
						className="m-3! hidden overflow-hidden rounded-lg border shadow-xs lg:block"
						style={{ width: 200, height: 120 }}
						nodeComponent={MiniDrawingMemo}
					/>
				</ReactFlow>
			</MiniLinesContext.Provider>
		</ReactFlowProvider>
	);
}

function FocusOn({
	x,
	y,
	cover,
}: {
	x: number | null;
	y: number | null;
	cover: number;
}) {
	const flow = useReactFlow();
	const height = useStore((state) => state.height);
	const moved = useRef(false);
	useEffect(() => {
		if (x === null || y === null) {
			if (moved.current) void flow.fitView({ ...FIT, ...GLIDE });
			moved.current = false;
			return;
		}
		if (height === 0) return;
		moved.current = true;
		const zoom = Math.max(flow.getZoom(), FOCUS_ZOOM);
		const hidden = Math.min(cover, height * 0.7);
		void flow.setCenter(x, y + hidden / 2 / zoom, { zoom, ...GLIDE });
	}, [flow, x, y, cover, height]);
	return null;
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
					strokeWidth={METRO.line * 2.5}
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
