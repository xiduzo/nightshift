import { type Flow, type FlowNode, standInOutcomes } from "@nightshift/flows";
import { Badge } from "@nightshift/ui/components/badge";
import { cn } from "@nightshift/ui/lib/utils";
import { MousePointerClickIcon, PlusIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { OUTCOME_COLOR_STYLE } from "../canvas";
import { type After, afterStation } from "./after";
import { CHEVRON_STEP, chamfered, chevronStops } from "./geometry";
import { metroLayout } from "./metro-layout";
import type {
	Box,
	Ghost,
	LineKind,
	MetroLine,
	MetroStation,
	MetroTraffic,
} from "./metro-model";
import { type RingChoice, RingMenu, type RingStart } from "./ring";
import { MetroViewport } from "./viewport";

export type MetroBuilder = {
	choices: readonly RingChoice[];
	recent: readonly string[];
	place: (ghost: Ghost, key: string) => void;
};

type OpenRing = { ghost: Ghost; start: RingStart };

const LINE_ORDER: Record<LineKind, number> = {
	ends: 0,
	fixing: 1,
	you: 2,
	usual: 3,
};

const PILL = 12;

function colorOf(line: MetroLine): string {
	return OUTCOME_COLOR_STYLE[line.color].color;
}

export function MetroMap({
	flow,
	traffic,
	selected,
	onSelect,
	builder,
}: {
	flow: Flow;
	traffic?: MetroTraffic;
	selected: string | null;
	onSelect: (nodeId: string) => void;
	builder?: MetroBuilder;
}) {
	const building = builder !== undefined;
	const map = useMemo(
		() => metroLayout(flow, traffic, building),
		[flow, traffic, building],
	);
	const [ring, setRing] = useState<OpenRing | null>(null);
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
	const moving = (line: MetroLine) =>
		!still && after !== null && after.lines.has(line.id);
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
							<g
								key={line.id}
								className="transition-opacity"
								opacity={lineFaded(line) ? 0.18 : 1}
							>
								<path
									d={chamfered(line.points, line.cut)}
									fill="none"
									stroke={colorOf(line)}
									strokeWidth={line.ghost ? 3 : line.width}
									strokeLinecap="butt"
									strokeLinejoin="miter"
									strokeOpacity={line.runs === 0 ? 0.35 : line.ghost ? 0.8 : 1}
									strokeDasharray={
										line.runs === 0 || line.ghost ? "4 6" : undefined
									}
								/>
								{line.runs === 0 || line.ghost ? null : (
									<Chevrons
										key={String(moving(line))}
										line={line}
										moving={moving(line)}
									/>
								)}
							</g>
						))}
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
						<LineNameBadge key={line.id} line={line} faded={lineFaded(line)} />
					))}
					{map.stations.map((station) =>
						station.ghost ? (
							<GhostStation
								key={station.node.id}
								station={station}
								ghost={station.ghost}
								name={names.get(station.ghost.from) ?? station.ghost.from}
								faded={faded(after, station)}
								onOpen={(start) =>
									station.ghost && setRing({ ghost: station.ghost, start })
								}
							/>
						) : (
							<Station
								key={station.node.id}
								station={station}
								selected={selected === station.node.id}
								faded={faded(after, station)}
								onSelect={onSelect}
								onPoint={setHovered}
								onGrow={growFrom(station.node, building, (ghost, start) =>
									setRing({ ghost, start }),
								)}
							/>
						),
					)}
				</MetroViewport>
			</div>
			<div className="flex items-center gap-2 border-t px-6 py-2.5 text-xs text-muted-foreground">
				<MousePointerClickIcon className="size-3.5" aria-hidden="true" />
				{hovered && after
					? afterText(names.get(hovered) ?? hovered, after)
					: building
						? "Click a station to set it up. Drag from a station to add a step after it."
						: "Click a station to set it up."}
			</div>
			{ring && builder ? (
				<RingMenu
					start={ring.start}
					choices={builder.choices}
					recent={builder.recent}
					onPlace={(choice) => builder.place(ring.ghost, choice.key)}
					onClose={() => setRing(null)}
				/>
			) : null}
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
	const d = chamfered(line.points, line.cut);
	const half = Math.max(2, line.width * 0.32);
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
						strokeWidth={1.8}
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

function LineNameBadge({ line, faded }: { line: MetroLine; faded: boolean }) {
	if (!line.name) return null;
	const color = colorOf(line);
	return (
		<div
			className={cn(
				"pointer-events-none absolute flex items-center gap-1 transition-opacity",
				faded && "opacity-20",
			)}
			style={{
				left: line.name.x,
				top: line.name.y,
				transform: `translate(-50%, -50%) rotate(${line.name.angle}deg)`,
			}}
		>
			<Badge
				variant="outline"
				className="bg-background font-mono"
				style={{ borderColor: color, color }}
			>
				{line.name.text}
			</Badge>
			{line.max !== null ? (
				<Badge className="bg-foreground font-mono text-background">
					{line.max}×
				</Badge>
			) : null}
		</div>
	);
}

function pillOf(station: MetroStation): Box | null {
	const { span } = station;
	if (span.x1 - span.x0 < 1 && span.y1 - span.y0 < 1) return null;
	return {
		x0: span.x0 - PILL,
		y0: span.y0 - PILL,
		x1: span.x1 + PILL,
		y1: span.y1 + PILL,
	};
}

function Station({
	station,
	selected,
	faded,
	onSelect,
	onPoint,
	onGrow,
}: {
	station: MetroStation;
	selected: boolean;
	faded: boolean;
	onSelect: (nodeId: string) => void;
	onPoint: (nodeId: string | null) => void;
	onGrow:
		| ((element: HTMLElement, from: { x: number; y: number }) => void)
		| null;
}) {
	const { node, at, span, caption } = station;
	const name = stationName(node);
	const top = span.y0 - PILL;
	const label =
		caption.side === "right"
			? { left: caption.x, top: at.y, transform: "translate(0, -50%)" }
			: caption.side === "above"
				? {
						left: caption.x,
						top: span.y0 - PILL - 6,
						transform: `translate(${caption.align === "center" ? "-50%" : "0"}, -100%)`,
					}
				: {
						left: caption.x,
						top: span.y1 + PILL + 6,
						transform: `translate(${caption.align === "center" ? "-50%" : "0"}, 0)`,
					};
	return (
		<button
			type="button"
			aria-pressed={selected}
			aria-label={name}
			onClick={() => onSelect(node.id)}
			onPointerDown={(event) => {
				if (!onGrow || event.button !== 0) return;
				event.stopPropagation();
				onGrow(event.currentTarget, { x: event.clientX, y: event.clientY });
			}}
			onPointerEnter={() => onPoint(node.id)}
			onPointerLeave={() => onPoint(null)}
			onFocus={() => onPoint(node.id)}
			onBlur={() => onPoint(null)}
			className={cn(
				"group absolute rounded-md transition-opacity outline-none focus-visible:ring-2 focus-visible:ring-ring",
				onGrow && "nopan nodrag",
				faded && "opacity-30",
			)}
			style={{
				left: span.x0 - PILL,
				top,
				width: span.x1 - span.x0 + 2 * PILL,
				height: span.y1 - span.y0 + 2 * PILL,
			}}
		>
			<span
				className={cn(
					"absolute text-sm font-medium whitespace-nowrap group-hover:underline",
					selected && "underline",
				)}
				style={{
					...label,
					left: label.left - (span.x0 - PILL),
					top: label.top - top,
				}}
			>
				{name}
				{station.visits !== null ? (
					<span className="ml-1.5 font-mono text-xs text-muted-foreground">
						{station.visits}×
					</span>
				) : null}
			</span>
		</button>
	);
}

const HOLD_MS = 300;
const DRAG_PX = 8;

function centreOf(element: HTMLElement) {
	const box = element.getBoundingClientRect();
	return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

function growFrom(
	node: FlowNode,
	building: boolean,
	open: (ghost: Ghost, start: RingStart) => void,
): ((element: HTMLElement, from: { x: number; y: number }) => void) | null {
	const outcome = standInOutcomes(node)[0];
	if (!building || outcome === undefined) return null;
	return (element, from) => {
		let done = false;
		const stop = () => {
			done = true;
			clearTimeout(timer);
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", stop);
		};
		const grow = (shown: boolean) => {
			if (done) return;
			stop();
			open(
				{ from: node.id, outcome },
				{ center: centreOf(element), pressed: true, shown },
			);
		};
		const move = (event: PointerEvent) => {
			if (Math.hypot(event.clientX - from.x, event.clientY - from.y) > DRAG_PX)
				grow(false);
		};
		const timer = setTimeout(() => grow(true), HOLD_MS);
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", stop, { once: true });
	};
}

function GhostStation({
	station,
	ghost,
	name,
	faded,
	onOpen,
}: {
	station: MetroStation;
	ghost: Ghost;
	name: string;
	faded: boolean;
	onOpen: (start: RingStart) => void;
}) {
	const { at } = station;
	return (
		<button
			type="button"
			aria-label={`Add a step after ${name}, for ${ghost.outcome}`}
			title={`Add a step for ${ghost.outcome}`}
			onPointerDown={(event) => {
				if (event.button !== 0) return;
				event.preventDefault();
				event.stopPropagation();
				onOpen({
					center: centreOf(event.currentTarget),
					pressed: true,
					shown: false,
				});
			}}
			onClick={(event) => {
				if (event.detail !== 0) return;
				onOpen({
					center: centreOf(event.currentTarget),
					pressed: false,
					shown: true,
				});
			}}
			className={cn(
				"nopan nodrag group absolute grid size-8 -translate-x-1/2 -translate-y-1/2 cursor-pointer place-items-center rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring",
				faded && "opacity-30",
			)}
			style={{ left: at.x, top: at.y }}
		>
			<PlusIcon
				className="size-3.5 text-foreground opacity-60 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
				aria-hidden="true"
			/>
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
	const pill = pillOf(station);
	const { span, shape, upright } = station;
	const at = { x: (span.x0 + span.x1) / 2, y: (span.y0 + span.y1) / 2 };
	const ring = pill ?? {
		x0: at.x - PILL,
		y0: at.y - PILL,
		x1: at.x + PILL,
		y1: at.y + PILL,
	};
	return (
		<g opacity={faded ? 0.3 : 1} className="transition-opacity">
			{selected ? (
				<rect
					x={ring.x0 - 6}
					y={ring.y0 - 6}
					width={ring.x1 - ring.x0 + 12}
					height={ring.y1 - ring.y0 + 12}
					rx={PILL + 6}
					fill="none"
					stroke="var(--foreground)"
					strokeWidth={1.5}
				/>
			) : null}
			{pill ? (
				<>
					<rect
						x={pill.x0}
						y={pill.y0}
						width={pill.x1 - pill.x0}
						height={pill.y1 - pill.y0}
						rx={PILL}
						fill="var(--foreground)"
						stroke="var(--background)"
						strokeWidth={3}
					/>
					{shape === "choice" ? (
						<rect
							x={-6}
							y={-6}
							width={12}
							height={12}
							transform={`translate(${(pill.x0 + pill.x1) / 2}, ${(pill.y0 + pill.y1) / 2}) rotate(45)`}
							fill="var(--background)"
						/>
					) : null}
				</>
			) : (
				<g transform={`translate(${at.x}, ${at.y})`}>
					<Mark shape={shape} upright={upright} />
				</g>
			)}
		</g>
	);
}

function Mark({
	shape,
	upright,
}: {
	shape: MetroStation["shape"];
	upright: boolean;
}) {
	if (shape === "start")
		return (
			<rect
				x={-14}
				y={-8}
				width={28}
				height={16}
				rx={3}
				fill="var(--foreground)"
			/>
		);
	if (shape === "end")
		return upright ? (
			<rect x={-4} y={-14} width={8} height={28} fill="var(--foreground)" />
		) : (
			<rect x={-14} y={-4} width={28} height={8} fill="var(--foreground)" />
		);
	if (shape === "choice")
		return (
			<rect
				x={-10}
				y={-10}
				width={20}
				height={20}
				rx={2}
				transform="rotate(45)"
				fill="var(--foreground)"
				stroke="var(--background)"
				strokeWidth={3}
			/>
		);
	if (shape === "ghost")
		return (
			<circle
				r={12}
				fill="var(--background)"
				stroke="var(--foreground)"
				strokeWidth={2.5}
				strokeDasharray="4 3"
			/>
		);
	if (shape === "ring")
		return (
			<circle
				r={13}
				fill="var(--background)"
				stroke="var(--foreground)"
				strokeWidth={5}
			/>
		);
	return (
		<circle
			r={10}
			fill="var(--foreground)"
			stroke="var(--background)"
			strokeWidth={3}
		/>
	);
}
