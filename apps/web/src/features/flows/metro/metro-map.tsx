import type { Flow, FlowNode } from "@nightshift/flows";
import { Badge } from "@nightshift/ui/components/badge";
import { cn } from "@nightshift/ui/lib/utils";
import { ArrowRightIcon, MousePointerClickIcon, Undo2Icon } from "lucide-react";
import { useMemo, useState } from "react";
import { nodeMeta } from "../canvas";
import { type After, afterStation } from "./after";
import { CHEVRON_STEP, chamfered, chevronStops } from "./geometry";
import { metroLayout } from "./metro-layout";
import type {
	LineKind,
	MetroLine,
	MetroStation,
	MetroTraffic,
} from "./metro-model";
import { MetroViewport } from "./viewport";

const LINE_COLOR: Record<LineKind, string> = {
	main: "var(--outcome-green)",
	side: "var(--outcome-violet)",
	attention: "var(--outcome-amber)",
	failure: "var(--outcome-red)",
	spur: "var(--muted-foreground)",
};

function colorOf(line: MetroLine): string {
	return LINE_COLOR[line.kind];
}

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
	const [hovered, setHovered] = useState<string | null>(null);
	const still = useStill();
	const after = useMemo(
		() => (hovered ? afterStation(map, hovered) : null),
		[map, hovered],
	);
	const names = useMemo(
		() => new Map(map.stations.map((s) => [s.node.id, stationName(s.node)])),
		[map],
	);
	const lineFaded = (line: MetroLine) =>
		after !== null && !after.lines.has(line.id);
	const showsWay = (line: MetroLine) =>
		after ? after.lines.has(line.id) : line.loop;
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
						? "Runs go left to right. Line width shows how often runs take it."
						: "Runs go left to right. Point at a station to see what comes next."}
				</span>
			</div>
			<div className="min-h-0 flex-1">
				<MetroViewport map={map} colorOf={colorOf}>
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
								className="transition-opacity"
								opacity={lineFaded(line) ? 0.18 : 1}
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
						{lines.map((line) =>
							showsWay(line) && line.runs !== 0 ? (
								<Chevrons
									key={`${line.id}:${after !== null && !still}`}
									line={line}
									moving={after !== null && !still}
								/>
							) : null,
						)}
						{map.stations.map((station) => (
							<Glyph
								key={station.node.id}
								station={station}
								selected={selected === station.node.id}
								faded={faded(after, station)}
							/>
						))}
					</svg>
					{lines.map((line) => (
						<LineTagBadge
							key={line.id}
							line={line}
							to={names.get(line.to) ?? line.to}
							faded={lineFaded(line)}
						/>
					))}
					{map.stations.map((station) => (
						<Station
							key={station.node.id}
							station={station}
							selected={selected === station.node.id}
							faded={faded(after, station)}
							onSelect={onSelect}
							onPoint={setHovered}
						/>
					))}
				</MetroViewport>
			</div>
			<div className="flex items-center gap-2 border-t px-6 py-2.5 text-xs text-muted-foreground">
				<MousePointerClickIcon className="size-3.5" aria-hidden="true" />
				{hovered && after
					? afterText(names.get(hovered) ?? hovered, after)
					: "Click a station to set it up."}
			</div>
		</div>
	);
}

const MARCH_SECONDS = 1.6;

function useStill(): boolean {
	const [still] = useState(
		() =>
			globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
			false,
	);
	return still;
}

function Chevrons({ line, moving }: { line: MetroLine; moving: boolean }) {
	const d = chamfered(line.points);
	const half = Math.max(1.8, line.width * 0.3);
	const depth = half * 0.9;
	const shape = `M${-depth / 2},${-half} L${depth / 2},0 L${-depth / 2},${half}`;
	const step = CHEVRON_STEP / line.length;
	return (
		<g>
			{chevronStops(line.length).map((stop) => {
				const at = stop / line.length;
				const to = Math.min(1, moving ? at + step : at);
				return (
					<path
						key={stop}
						d={shape}
						fill="none"
						stroke="var(--background)"
						strokeWidth={1.6}
						strokeLinecap="round"
						strokeLinejoin="round"
					>
						<animateMotion
							path={d}
							rotate="auto"
							keyPoints={`${at};${to}`}
							keyTimes="0;1"
							calcMode="linear"
							dur={`${MARCH_SECONDS}s`}
							repeatCount="indefinite"
						/>
					</path>
				);
			})}
		</g>
	);
}

function stationName(node: FlowNode): string {
	return node.label?.trim() || node.id;
}

function faded(after: After | null, station: MetroStation): boolean {
	return after !== null && !after.stations.has(station.node.id);
}

function afterText(name: string, after: After): string {
	if (after.ends === 0)
		return `After ${name}, runs go back to an earlier step.`;
	return `After ${name}: ${after.ends} ${after.ends === 1 ? "way" : "ways"} to end.`;
}

function LineTagBadge({
	line,
	to,
	faded,
}: {
	line: MetroLine;
	to: string;
	faded: boolean;
}) {
	if (!line.label || !line.tag) return null;
	const color = LINE_COLOR[line.kind];
	const Icon = line.tag === "back" ? Undo2Icon : ArrowRightIcon;
	return (
		<Badge
			variant="outline"
			className={cn(
				"absolute -translate-x-1/2 -translate-y-1/2 bg-background font-mono transition-opacity",
				faded && "opacity-20",
			)}
			style={{
				left: line.label.x,
				top: line.label.y,
				borderColor: color,
				color,
			}}
		>
			<Icon aria-hidden="true" />
			{line.tag === "back" ? "back" : to}
			{line.max !== null ? ` · max ${line.max}` : null}
			{line.runs !== null ? ` · ${line.runs}×` : null}
		</Badge>
	);
}

function Station({
	station,
	selected,
	faded,
	onSelect,
	onPoint,
}: {
	station: MetroStation;
	selected: boolean;
	faded: boolean;
	onSelect: (nodeId: string) => void;
	onPoint: (nodeId: string | null) => void;
}) {
	const { node, at, shape } = station;
	const name = stationName(node);
	const kind = nodeMeta(node).label.toLowerCase();
	const beside = !station.onMain && station.row !== 0 && shape === "terminal";
	return (
		<button
			type="button"
			aria-pressed={selected}
			onClick={() => onSelect(node.id)}
			onPointerEnter={() => onPoint(node.id)}
			onPointerLeave={() => onPoint(null)}
			onFocus={() => onPoint(node.id)}
			onBlur={() => onPoint(null)}
			className={cn(
				"group absolute flex max-w-40 flex-col rounded-md text-left transition-opacity outline-none focus-visible:ring-2 focus-visible:ring-ring",
				faded && "opacity-30",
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
	faded,
}: {
	station: MetroStation;
	selected: boolean;
	faded: boolean;
}) {
	const { at, shape } = station;
	return (
		<g
			transform={`translate(${at.x}, ${at.y})`}
			opacity={faded ? 0.3 : 1}
			className="transition-opacity"
		>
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
