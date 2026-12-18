import type { Flow, FlowNode } from "@nightshift/flows";
import { Badge } from "@nightshift/ui/components/badge";
import { cn } from "@nightshift/ui/lib/utils";
import { MousePointerClickIcon } from "lucide-react";
import {
	type ReactNode,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
} from "react";
import { OUTCOME_COLOR_STYLE } from "../canvas";
import { type After, afterStation } from "./after";
import { PILL } from "./captions";
import { CHEVRON_STEP, chamfered, chevronStops } from "./geometry";
import { GhostStation, growFrom, placeOf } from "./grow";
import { metroLayout } from "./metro-layout";
import type {
	Box,
	Ghost,
	LineKind,
	MetroLine,
	MetroStation,
	MetroTraffic,
} from "./metro-model";
import { guessNext, type RingChoice, RingMenu, type RingStart } from "./ring";
import { Mark } from "./station-mark";
import { MetroViewport } from "./viewport";

export type MetroBuilder = {
	choices: readonly RingChoice[];
	recent: readonly string[];
	others: readonly Flow[];
	place: (ghost: Ghost, key: string) => void;
};

type OpenRing = { ghost: Ghost; start: RingStart };

const LINE_ORDER: Record<LineKind, number> = {
	ends: 0,
	fixing: 1,
	you: 2,
	usual: 3,
};

function colorOf(line: MetroLine): string {
	return OUTCOME_COLOR_STYLE[line.color].color;
}

export function MetroMap({
	flow,
	traffic,
	period,
	corner,
	selected,
	onSelect,
	builder,
	cover = 0,
	marks,
}: {
	marks?: ReadonlyMap<string, ReactNode>;
	flow: Flow;
	traffic?: MetroTraffic;
	period?: string;
	corner?: ReactNode;
	cover?: number;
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
	const fast = (line: MetroLine) => after?.lines.has(line.id) ?? false;
	return (
		<div className="flex h-full min-h-0 flex-col bg-background">
			<div className="flex items-center gap-3 px-6 pt-5 pb-2">
				<h2 className="text-sm font-medium">Every way a run can go</h2>
				{traffic ? (
					<Badge variant="outline">
						{traffic.runs} {traffic.runs === 1 ? "run" : "runs"}
						{period ? ` · ${period}` : ""}
					</Badge>
				) : null}
				<span className="text-xs text-muted-foreground">
					{traffic
						? "Line width shows how often runs take it."
						: "Runs go left to right. Point at a station to see what comes next."}
				</span>
			</div>
			<div className="relative min-h-0 flex-1">
				{corner ? (
					<div className="absolute top-2 right-4 z-10">{corner}</div>
				) : null}
				<MetroViewport
					map={map}
					colorOf={colorOf}
					focus={
						map.stations.find((station) => station.node.id === selected)?.at ??
						null
					}
					cover={cover}
				>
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
									d={chamfered(line.points, line.cuts)}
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
									<Chevrons line={line} still={still} fast={fast(line)} />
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
								mark={marks?.get(station.node.id)}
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
					: [
							traffic
								? `Numbers come from the last ${traffic.runs} ${traffic.runs === 1 ? "run" : "runs"}.`
								: null,
							"Click a station to set it up.",
							building ? "Drag from a station to add a step after it." : null,
						]
							.filter(Boolean)
							.join(" ")}
			</div>
			{ring && builder ? (
				<RingMenu
					start={ring.start}
					place={placeOf(map, names, ring.ghost, colorOf)}
					choices={builder.choices}
					recent={builder.recent}
					guesses={guessNext(flow, ring.ghost, builder.others)}
					onPlace={(choice) => builder.place(ring.ghost, choice.key)}
					onClose={() => setRing(null)}
				/>
			) : null}
		</div>
	);
}

const MARCH_SECONDS = { calm: 9, fast: 1.6 };

function useStill(): boolean {
	const [still] = useState(
		() =>
			globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches ??
			false,
	);
	return still;
}

function Chevrons({
	line,
	still,
	fast,
}: {
	line: MetroLine;
	still: boolean;
	fast: boolean;
}) {
	const group = useRef<SVGGElement>(null);
	const was = useRef<number | null>(null);
	const seconds = fast ? MARCH_SECONDS.fast : MARCH_SECONDS.calm;
	useLayoutEffect(() => {
		const marches = [
			...(group.current?.querySelectorAll("animateMotion") ?? []),
		];
		const phase = phaseOf(marches[0], was.current);
		was.current = seconds;
		for (const march of marches) march.beginElementAt?.(-phase * seconds);
	}, [seconds]);
	const d = chamfered(line.points, line.cuts);
	const half = Math.max(2, line.width * 0.32);
	const depth = half * 0.9;
	const shape = `M${-depth / 2},${-half} L${depth / 2},0 L${-depth / 2},${half}`;
	const step = CHEVRON_STEP / line.length;
	return (
		<g ref={group}>
			{chevronStops(line.length).map((stop) => {
				const at = stop / line.length;
				const to = Math.min(1, still ? at : at + step);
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
							begin="indefinite"
							dur={`${seconds}s`}
							repeatCount="indefinite"
						/>
					</path>
				);
			})}
		</g>
	);
}

function phaseOf(
	march: SVGAnimationElement | undefined,
	seconds: number | null,
): number {
	if (!march || seconds === null || !march.getStartTime) return 0;
	const elapsed = march.getCurrentTime() - march.getStartTime();
	return (((elapsed / seconds) % 1) + 1) % 1;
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
	mark,
}: {
	mark?: ReactNode;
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
					"absolute text-sm font-medium whitespace-nowrap",
					caption.align === "center" &&
						caption.side !== "right" &&
						"text-center",
				)}
				style={{
					...label,
					left: label.left - (span.x0 - PILL),
					top: label.top - top,
				}}
			>
				<span
					className={cn("block group-hover:underline", selected && "underline")}
				>
					{name}
				</span>
				{station.detail ? (
					<span
						className={cn(
							"font-mono text-xs font-normal text-muted-foreground",
							mark
								? "flex items-center gap-1.5 [&>[role=img]]:size-3.5"
								: "block",
							mark &&
								caption.align === "center" &&
								caption.side !== "right" &&
								"justify-center",
						)}
					>
						{mark}
						{station.detail}
					</span>
				) : null}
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
