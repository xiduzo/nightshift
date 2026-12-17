import { Badge } from "@nightshift/ui/components/badge";
import { Button } from "@nightshift/ui/components/button";
import { Kbd } from "@nightshift/ui/components/kbd";
import { cn } from "@nightshift/ui/lib/utils";
import { ChevronRightIcon } from "lucide-react";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";
import { OUTCOME_COLOR_STYLE } from "../../canvas";
import type { Point } from "../metro-model";
import { KitList, SearchList } from "./ring-list";
import {
	type Aim,
	aimAt,
	arcAngles,
	keyedAim,
	lastIn,
	nextItem,
	type Picked,
	picked,
	RING,
	RING_SLOTS,
	type RingChoice,
	type RingItem,
	type RingSlot,
	slotByKey,
	slotItems,
	slotKits,
	slotLabel,
} from "./ring-model";

export type RingStart = { center: Point; pressed: boolean; shown: boolean };

export type RingPlace = {
	from: string;
	outcome: string;
	next: string | null;
	color: string;
};

const AIM_COLOR = OUTCOME_COLOR_STYLE.green.color;
const HOLD_MS = 300;

type Mode =
	| { kind: "ring" }
	| { kind: "kits"; slot: RingSlot }
	| { kind: "search"; query: string };

export function RingMenu({
	start,
	place,
	choices,
	recent,
	onPlace,
	onClose,
}: {
	start: RingStart;
	place: RingPlace;
	choices: readonly RingChoice[];
	recent: readonly string[];
	onPlace: (choice: RingChoice) => void;
	onClose: () => void;
}) {
	const { center } = start;
	const [pressed, setPressed] = useState(start.pressed);
	const [shown, setShown] = useState(start.shown);
	const [pointer, setPointer] = useState<Point>({ x: 0, y: 0 });
	const [keyed, setKeyed] = useState<Aim | null>(null);
	const [mode, setMode] = useState<Mode>({ kind: "ring" });
	const locked = useRef<RingSlot | null>(null);

	const pointed = aimAt(pointer, locked.current, choices);
	if (Math.hypot(pointer.x, pointer.y) < RING.disc)
		locked.current = pointed.slot;
	const aim = keyed ?? pointed;
	const result = picked(aim, choices, recent);

	const choose = useCallback(
		(chosen: Picked) => {
			if (chosen === null) return;
			if (chosen.kind === "kits") {
				setShown(true);
				setMode({ kind: "kits", slot: chosen.slot });
				return;
			}
			onPlace(chosen.choice);
			onClose();
		},
		[onPlace, onClose],
	);

	const move = useCallback(
		(event: { clientX: number; clientY: number }) => {
			const next = { x: event.clientX - center.x, y: event.clientY - center.y };
			setPointer(next);
			if (Math.hypot(next.x, next.y) >= RING.dead) setKeyed(null);
		},
		[center],
	);

	const latest = useRef({ result, choose });
	latest.current = { result, choose };

	useEffect(() => {
		if (!pressed) return;
		const timer = setTimeout(() => setShown(true), HOLD_MS);
		const up = () => {
			setPressed(false);
			const { result: now, choose: pick } = latest.current;
			if (now === null) setShown(true);
			else pick(now);
		};
		window.addEventListener("pointermove", move);
		window.addEventListener("pointerup", up, { once: true });
		return () => {
			clearTimeout(timer);
			window.removeEventListener("pointermove", move);
			window.removeEventListener("pointerup", up);
		};
	}, [pressed, move]);

	useEffect(() => {
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape") {
				event.preventDefault();
				event.stopPropagation();
				if (mode.kind === "ring") onClose();
				else setMode({ kind: "ring" });
				return;
			}
			if (mode.kind !== "ring") return;
			const slot = slotByKey(event.key);
			if (slot) {
				event.preventDefault();
				setShown(true);
				setKeyed(keyedAim(choices, recent, slot));
				return;
			}
			if (event.key === "Tab") {
				event.preventDefault();
				setShown(true);
				setKeyed(
					nextItem(
						choices,
						recent,
						aim.slot ? aim : keyedAim(choices, recent, "do"),
						event.shiftKey ? -1 : 1,
					),
				);
				return;
			}
			if (event.key === "Enter") {
				event.preventDefault();
				latest.current.choose(latest.current.result);
				return;
			}
			if (
				event.key.length === 1 &&
				event.key !== " " &&
				!event.metaKey &&
				!event.ctrlKey &&
				!event.altKey
			) {
				event.preventDefault();
				setShown(true);
				setMode({ kind: "search", query: event.key });
			}
		};
		window.addEventListener("keydown", onKey, true);
		return () => window.removeEventListener("keydown", onKey, true);
	}, [mode.kind, choices, recent, aim, onClose]);

	const reach = Math.hypot(pointer.x, pointer.y);
	const arcOpen =
		aim.slot !== null && (aim.item !== null || reach > RING.family + 24);

	return createPortal(
		// biome-ignore lint/a11y/useKeyWithClickEvents: the window listener above takes the keys of the ring.
		<div
			role="dialog"
			aria-label="Add a station"
			className={cn(
				"fixed inset-0 z-50 transition-[backdrop-filter,background-color] duration-150 motion-reduce:transition-none",
				(shown || mode.kind !== "ring") && "bg-background/50 backdrop-blur-sm",
				pressed && "cursor-grabbing",
			)}
			onPointerMove={pressed ? undefined : move}
			onClick={(event) => {
				if (pressed || event.target !== event.currentTarget) return;
				if (mode.kind !== "ring") {
					onClose();
					return;
				}
				const far = Math.hypot(
					event.clientX - center.x,
					event.clientY - center.y,
				);
				if (far > RING.arc + 80) onClose();
				else choose(result);
			}}
		>
			<div className="absolute" style={{ left: center.x, top: center.y }}>
				{mode.kind === "ring" && shown ? (
					<>
						<Disc aim={aim} pointer={keyed ? null : pointer} />
						<FamilyLabels
							choices={choices}
							recent={recent}
							aim={aim}
							keys={!pressed}
						/>
						{arcOpen && aim.slot ? (
							<Arc
								slot={aim.slot}
								items={slotItems(choices, aim.slot)}
								active={result}
								onPick={choose}
							/>
						) : null}
						<Where place={place} center={center} />
						<Hint result={result} pressed={pressed} />
					</>
				) : null}
				{mode.kind === "ring" && !shown && result ? (
					<Flick pointer={pointer} result={result} slot={aim.slot} />
				) : null}
				{mode.kind === "kits" ? (
					<Floating slot={mode.slot}>
						<KitList
							slot={mode.slot}
							kits={slotKits(choices, mode.slot)}
							onPick={(choice) => choose({ kind: "choice", choice })}
						/>
					</Floating>
				) : null}
				{mode.kind === "search" ? (
					<div className="absolute top-0 left-0 -translate-y-1/2">
						<SearchList
							choices={choices}
							query={mode.query}
							onQuery={(query) => setMode({ kind: "search", query })}
							onPick={(choice) => choose({ kind: "choice", choice })}
						/>
						<Badge variant="secondary" className="mt-2">
							<Kbd>Esc</Kbd> brings the ring back
						</Badge>
					</div>
				) : null}
			</div>
		</div>,
		document.body,
	);
}

function polar(angle: number, reach: number): Point {
	const radians = (angle * Math.PI) / 180;
	return { x: Math.cos(radians) * reach, y: Math.sin(radians) * reach };
}

function wedge(angle: number): string {
	const a = polar(angle - 30, RING.dead);
	const b = polar(angle - 30, RING.disc);
	const c = polar(angle + 30, RING.disc);
	const d = polar(angle + 30, RING.dead);
	return `M${a.x},${a.y} L${b.x},${b.y} A${RING.disc},${RING.disc} 0 0 1 ${c.x},${c.y} L${d.x},${d.y} A${RING.dead},${RING.dead} 0 0 0 ${a.x},${a.y} Z`;
}

function Disc({ aim, pointer }: { aim: Aim; pointer: Point | null }) {
	const size = RING.disc + 4;
	const active = RING_SLOTS.find((each) => each.slot === aim.slot);
	return (
		<svg
			width={size * 2}
			height={size * 2}
			viewBox={`${-size} ${-size} ${size * 2} ${size * 2}`}
			className="pointer-events-none absolute overflow-visible"
			style={{ left: -size, top: -size }}
			aria-hidden="true"
		>
			<circle
				r={RING.disc}
				fill="color-mix(in oklch, var(--popover) 92%, transparent)"
				stroke="var(--border)"
			/>
			{active ? (
				<path
					d={wedge(active.angle)}
					fill={`color-mix(in oklch, ${AIM_COLOR} 22%, transparent)`}
				/>
			) : null}
			<circle
				r={RING.dead}
				fill="none"
				stroke="var(--muted-foreground)"
				strokeDasharray="3 4"
			/>
			{RING_SLOTS.map(({ slot, angle }) => {
				const at = polar(angle, RING.family);
				const on = slot === aim.slot;
				return (
					<g key={slot} transform={`translate(${at.x}, ${at.y})`}>
						<circle
							r={20}
							fill={on ? "var(--background)" : "var(--muted)"}
							stroke={on ? AIM_COLOR : "none"}
							strokeWidth={2.5}
						/>
						<SlotGlyph slot={slot} on={on} />
					</g>
				);
			})}
			{pointer && Math.hypot(pointer.x, pointer.y) >= RING.dead ? (
				<line
					x1={0}
					y1={0}
					x2={pointer.x}
					y2={pointer.y}
					stroke="var(--foreground)"
					strokeDasharray="4 4"
					strokeWidth={1.5}
				/>
			) : null}
		</svg>
	);
}

function SlotGlyph({ slot, on }: { slot: RingSlot; on: boolean }) {
	const fill = on ? "var(--foreground)" : "var(--muted-foreground)";
	if (slot === "do") return <circle r={6} fill={fill} />;
	if (slot === "decide")
		return (
			<rect
				x={-6}
				y={-6}
				width={12}
				height={12}
				transform="rotate(45)"
				fill={fill}
			/>
		);
	if (slot === "hold")
		return <rect x={-8} y={-6} width={16} height={12} rx={2} fill={fill} />;
	if (slot === "end")
		return <rect x={-9} y={-3} width={18} height={6} fill={fill} />;
	if (slot === "compose")
		return <circle r={6} fill="none" stroke={fill} strokeWidth={3} />;
	return <path d="M0,-8 L7,-4 L7,4 L0,8 L-7,4 L-7,-4 Z" fill={fill} />;
}

function FamilyLabels({
	choices,
	recent,
	aim,
	keys,
}: {
	choices: readonly RingChoice[];
	recent: readonly string[];
	aim: Aim;
	keys: boolean;
}) {
	return RING_SLOTS.map(({ slot, angle, key }) => {
		const at = polar(angle, RING.disc + 30);
		const on = slot === aim.slot;
		if (on && aim.item !== null) return null;
		const last = lastIn(choices, recent, slot);
		return (
			<span
				key={slot}
				className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center text-sm font-medium whitespace-nowrap"
				style={{ left: at.x, top: at.y, color: on ? AIM_COLOR : undefined }}
			>
				<span>
					{keys ? (
						<span className="mr-1 font-mono text-muted-foreground">{key}</span>
					) : null}
					{slotLabel(slot)}
				</span>
				{last && slot !== "end" ? (
					<span className="font-mono text-xs text-muted-foreground">
						last: {last.label}
					</span>
				) : null}
			</span>
		);
	});
}

function Arc({
	slot,
	items,
	active,
	onPick,
}: {
	slot: RingSlot;
	items: readonly RingItem[];
	active: Picked;
	onPick: (picked: Picked) => void;
}) {
	const angles = arcAngles(slot, items.length);
	return items.map((item, index) => {
		const at = polar(angles[index] ?? 0, RING.arc);
		const on =
			active !== null &&
			(item.kind === "kits"
				? active.kind === "kits"
				: active.kind === "choice" && active.choice.key === item.choice.key);
		return (
			<Button
				key={item.kind === "kits" ? "kits" : item.choice.key}
				variant="outline"
				size="sm"
				className="absolute -translate-x-1/2 -translate-y-1/2 rounded-full bg-background"
				style={{
					left: at.x,
					top: at.y,
					...(on ? { borderColor: AIM_COLOR, color: AIM_COLOR } : {}),
				}}
				onClick={() => onPick(item)}
			>
				{item.kind === "kits" ? (
					<>
						Kits
						<ChevronRightIcon aria-hidden="true" />
					</>
				) : (
					item.choice.label
				)}
			</Button>
		);
	});
}

const EDGE = 8;
const WHERE_HEIGHT = 40;
const ARC_CLEAR = RING.arc + 36;
const BELOW_HINT = RING.arc + 96;

function Where({ place, center }: { place: RingPlace; center: Point }) {
	const strip = useRef<HTMLDivElement>(null);
	const [shift, setShift] = useState(0);
	useLayoutEffect(() => {
		const width = strip.current?.offsetWidth ?? 0;
		const left = center.x - width / 2;
		const right = center.x + width / 2;
		const room = window.innerWidth - EDGE;
		setShift(left < EDGE ? EDGE - left : right > room ? room - right : 0);
	}, [center]);
	const above = center.y - ARC_CLEAR - WHERE_HEIGHT > EDGE;
	const track = (
		<span
			className="h-1.5 w-8 rounded-full"
			style={{ background: place.color }}
		/>
	);
	return (
		<div
			ref={strip}
			className={cn(
				"pointer-events-none absolute flex -translate-x-1/2 items-center gap-2 rounded-full border bg-background px-3 py-1.5 text-sm whitespace-nowrap shadow-sm",
				above && "-translate-y-full",
			)}
			style={{ left: shift, top: above ? -ARC_CLEAR : BELOW_HINT }}
		>
			<span className="size-3 rounded-full bg-foreground" />
			<span className="font-medium">{place.from}</span>
			{track}
			<Badge
				variant="outline"
				className="font-mono"
				style={{ borderColor: place.color, color: place.color }}
			>
				{place.outcome}
			</Badge>
			{track}
			<span className="size-4 rounded-full border-2 border-dashed border-foreground" />
			<span className="text-muted-foreground">new step</span>
			{place.next ? (
				<>
					{track}
					<span className="size-3 rounded-full bg-foreground" />
					<span className="font-medium">{place.next}</span>
				</>
			) : null}
		</div>
	);
}

function pickedLabel(result: Picked): string {
	if (result === null) return "";
	return result.kind === "kits" ? "Kits" : result.choice.label;
}

function Hint({ result, pressed }: { result: Picked; pressed: boolean }) {
	const text =
		result === null
			? "Point at a family, or type to search"
			: result.kind === "kits"
				? `${pressed ? "Let go" : "Click"} to see the kits`
				: `${pressed ? "Let go" : "Click"} to add ${result.choice.label}`;
	return (
		<div
			className="pointer-events-none absolute flex -translate-x-1/2 flex-col items-center gap-1.5"
			style={{ left: 0, top: RING.arc + 36 }}
		>
			<Badge variant="secondary">{text}</Badge>
			{pressed ? null : (
				<span className="flex items-center gap-2 text-xs whitespace-nowrap text-muted-foreground">
					<Kbd>1–6</Kbd> family <Kbd>Tab</Kbd> next node type <Kbd>Enter</Kbd>{" "}
					add
				</span>
			)}
		</div>
	);
}

function Flick({
	pointer,
	result,
	slot,
}: {
	pointer: Point;
	result: Picked;
	slot: RingSlot | null;
}) {
	return (
		<>
			<svg
				className="pointer-events-none absolute overflow-visible"
				width={1}
				height={1}
				aria-hidden="true"
			>
				<line
					x1={0}
					y1={0}
					x2={pointer.x}
					y2={pointer.y}
					stroke={AIM_COLOR}
					strokeWidth={4}
					strokeLinecap="round"
				/>
			</svg>
			<Badge
				variant="outline"
				className="pointer-events-none absolute bg-background"
				style={{
					left: pointer.x + 14,
					top: pointer.y - 28,
					borderColor: AIM_COLOR,
					color: AIM_COLOR,
				}}
			>
				{slot ? `${slotLabel(slot)} › ` : ""}
				{pickedLabel(result)}
			</Badge>
		</>
	);
}

function Floating({ slot, children }: { slot: RingSlot; children: ReactNode }) {
	const angle = RING_SLOTS.find((each) => each.slot === slot)?.angle ?? 0;
	const at = polar(angle, RING.arc + 40);
	const left = at.x < 0;
	return (
		<div
			className={cn("absolute -translate-y-1/2", left && "-translate-x-full")}
			style={{ left: at.x, top: at.y }}
		>
			{children}
		</div>
	);
}
