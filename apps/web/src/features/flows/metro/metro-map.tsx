import type { Flow } from "@nightshift/flows";
import { Badge } from "@nightshift/ui/components/badge";
import { cn } from "@nightshift/ui/lib/utils";
import { MousePointerClickIcon } from "lucide-react";
import { useMemo } from "react";
import { nodeMeta, outcomeLabel } from "../canvas";
import {
	chamfered,
	type LineKind,
	type MetroLine,
	type MetroStation,
	type MetroTraffic,
	metroLayout,
} from "./metro-layout";

const LINE_COLOR: Record<LineKind, string> = {
	main: "var(--outcome-green)",
	side: "var(--outcome-violet)",
	attention: "var(--outcome-amber)",
	failure: "var(--outcome-red)",
	spur: "var(--muted-foreground)",
};

const LINE_ORDER: Record<LineKind, number> = {
	spur: 0,
	side: 1,
	failure: 2,
	attention: 3,
	main: 4,
};

export function MetroMap({
	flow,
	traffic,
	selected,
	onSelect,
}: {
	flow: Flow;
	traffic?: MetroTraffic;
	selected: string | null;
	onSelect: (nodeId: string) => void;
}) {
	const map = useMemo(() => metroLayout(flow, traffic), [flow, traffic]);
	const lines = [...map.lines].sort(
		(a, b) => LINE_ORDER[a.kind] - LINE_ORDER[b.kind],
	);
	return (
		<div className="flex h-full min-h-0 flex-col bg-background">
			<div className="flex items-center gap-3 px-6 pt-5 pb-2">
				<h2 className="text-sm font-medium">Every way a run can go</h2>
				{traffic ? (
					<Badge variant="outline">
						{traffic.runs} {traffic.runs === 1 ? "run" : "runs"}
					</Badge>
				) : null}
				<span className="text-xs text-muted-foreground">
					{traffic
						? "Line width shows how often runs take it."
						: "The long line is the usual route. Branches show the other ways."}
				</span>
			</div>
			<div className="min-h-0 flex-1 overflow-auto">
				<div
					className="relative mx-auto"
					style={{ width: map.width, height: map.height }}
				>
					<svg
						width={map.width}
						height={map.height}
						viewBox={`0 0 ${map.width} ${map.height}`}
						className="absolute inset-0"
						aria-hidden="true"
					>
						{lines.map((line) => (
							<path
								key={line.id}
								d={chamfered(line.points)}
								fill="none"
								stroke={LINE_COLOR[line.kind]}
								strokeWidth={line.width}
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeOpacity={line.runs === 0 ? 0.35 : 1}
								strokeDasharray={line.runs === 0 ? "4 6" : undefined}
							/>
						))}
						{lines.flatMap((line) =>
							line.arrows.map((arrow) => (
								<path
									key={`${line.id}:${arrow.x}:${arrow.y}`}
									d={chevron(line.width)}
									transform={`translate(${arrow.x}, ${arrow.y}) rotate(${arrow.angle})`}
									fill="none"
									stroke={LINE_COLOR[line.kind]}
									strokeWidth={2}
									strokeLinecap="round"
									strokeLinejoin="round"
									strokeOpacity={line.runs === 0 ? 0.35 : 1}
								/>
							)),
						)}
						{map.stations.map((station) => (
							<Glyph
								key={station.node.id}
								station={station}
								selected={selected === station.node.id}
							/>
						))}
					</svg>
					{lines.map((line) => (
						<LinePill key={line.id} line={line} />
					))}
					{map.stations.map((station) => (
						<Station
							key={station.node.id}
							station={station}
							selected={selected === station.node.id}
							onSelect={onSelect}
						/>
					))}
				</div>
			</div>
			<div className="flex items-center gap-2 border-t px-6 py-2.5 text-xs text-muted-foreground">
				<MousePointerClickIcon className="size-3.5" aria-hidden="true" />
				Click a station to set it up.
			</div>
		</div>
	);
}

function chevron(width: number): string {
	const half = Math.max(4.5, width / 2 + 2.5);
	const depth = half * 0.7;
	return `M${-depth / 2},${-half} L${depth / 2},0 L${-depth / 2},${half}`;
}

function LinePill({ line }: { line: MetroLine }) {
	if (!line.label) return null;
	const names = [
		...new Set(line.edges.map((edge) => outcomeLabel(edge.outcome))),
	];
	const color = LINE_COLOR[line.kind];
	return (
		<Badge
			variant="outline"
			className="absolute -translate-x-1/2 -translate-y-1/2 gap-1.5 bg-background font-mono"
			style={{
				left: line.label.x,
				top: line.label.y,
				borderColor: color,
				color,
			}}
		>
			<span
				className="size-1.5 rounded-full"
				style={{ background: color }}
				aria-hidden="true"
			/>
			{names.join(" / ")}
			{line.runs !== null ? ` · ${line.runs}×` : null}
		</Badge>
	);
}

function Station({
	station,
	selected,
	onSelect,
}: {
	station: MetroStation;
	selected: boolean;
	onSelect: (nodeId: string) => void;
}) {
	const { node, at, shape } = station;
	const name = node.label?.trim() || node.id;
	const kind = nodeMeta(node).label.toLowerCase();
	const beside = !station.onMain && station.row !== 0 && shape === "terminal";
	return (
		<button
			type="button"
			aria-pressed={selected}
			onClick={() => onSelect(node.id)}
			className={cn(
				"group absolute flex max-w-40 flex-col rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
				beside ? "-translate-y-1/2 pl-7" : "pt-6 pl-[25px]",
			)}
			style={{ left: at.x - 11, top: beside ? at.y : at.y - 11 }}
		>
			<span
				className={cn(
					"text-xs leading-tight font-medium group-hover:underline",
					selected && "underline",
				)}
			>
				{name}
			</span>
			<span className="font-mono text-[10.5px] text-muted-foreground">
				{kind}
				{station.visits !== null ? ` · ${station.visits}×` : null}
			</span>
		</button>
	);
}

function Glyph({
	station,
	selected,
}: {
	station: MetroStation;
	selected: boolean;
}) {
	const { at, shape } = station;
	return (
		<g transform={`translate(${at.x}, ${at.y})`}>
			{selected ? (
				<circle
					r={18}
					fill="none"
					stroke="var(--foreground)"
					strokeWidth={1.5}
				/>
			) : null}
			{shape === "terminal" ? (
				<rect
					x={-11}
					y={-6}
					width={22}
					height={12}
					rx={3}
					fill="var(--foreground)"
				/>
			) : shape === "choice" ? (
				<rect
					x={-8}
					y={-8}
					width={16}
					height={16}
					rx={2}
					transform="rotate(45)"
					fill="var(--foreground)"
					stroke="var(--background)"
					strokeWidth={2}
				/>
			) : (
				<circle
					r={8}
					fill="var(--background)"
					stroke="var(--foreground)"
					strokeWidth={3.5}
				/>
			)}
		</g>
	);
}
