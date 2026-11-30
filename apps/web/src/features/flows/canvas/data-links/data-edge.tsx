import { Badge } from "@nightshift/ui/components/badge";
import {
	BaseEdge,
	type Edge,
	EdgeLabelRenderer,
	type EdgeProps,
	getBezierPath,
	type InternalNode,
	Position,
	useInternalNode,
} from "@xyflow/react";
import { memo } from "react";

export type DataEdgeData = {
	refs: string[];
};

export type DataCanvasEdge = Edge<DataEdgeData, "data">;

const STROKE = "color-mix(in oklch, var(--muted-foreground) 70%, transparent)";

const ARROW_ID = "ns-data-arrow";

export function DataMarker() {
	return (
		<svg className="absolute size-0" aria-hidden="true">
			<defs>
				<marker
					id={ARROW_ID}
					viewBox="0 0 10 10"
					refX="9"
					refY="5"
					markerWidth="7"
					markerHeight="7"
					markerUnits="userSpaceOnUse"
					orient="auto-start-reverse"
				>
					<path d="M0,0 L10,5 L0,10 z" style={{ fill: STROKE }} />
				</marker>
			</defs>
		</svg>
	);
}

function anchor(node: InternalNode, side: "top" | "bottom") {
	const { x, y } = node.internals.positionAbsolute;
	const width = node.measured.width ?? 0;
	const height = node.measured.height ?? 0;
	return { x: x + width / 2, y: side === "top" ? y : y + height };
}

function refsText(refs: readonly string[]): string {
	const [first] = refs;
	return refs.length > 1 ? `${first} +${refs.length - 1}` : (first ?? "");
}

export const DataEdge = memo(function DataEdge({
	id,
	source,
	target,
	data,
}: EdgeProps<DataCanvasEdge>) {
	const from = useInternalNode(source);
	const to = useInternalNode(target);
	if (!from || !to) return null;
	const start = anchor(from, "bottom");
	const end = anchor(to, "top");
	const [path, labelX, labelY] = getBezierPath({
		sourceX: start.x,
		sourceY: start.y,
		sourcePosition: Position.Bottom,
		targetX: end.x,
		targetY: end.y,
		targetPosition: Position.Top,
	});
	const refs = data?.refs ?? [];
	return (
		<>
			<BaseEdge
				id={id}
				path={path}
				interactionWidth={0}
				markerEnd={`url(#${ARROW_ID})`}
				style={{
					stroke: STROKE,
					strokeWidth: 1.5,
					strokeDasharray: "1 5",
					strokeLinecap: "round",
				}}
			/>
			{refs.length > 0 ? (
				<EdgeLabelRenderer>
					<Badge
						variant="outline"
						title={refs.join(", ")}
						className="nodrag nopan pointer-events-auto absolute h-5 border-dashed bg-card font-mono text-[11px] font-normal text-muted-foreground shadow-xs"
						style={{
							transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
						}}
					>
						{refsText(refs)}
					</Badge>
				</EdgeLabelRenderer>
			) : null}
		</>
	);
});
