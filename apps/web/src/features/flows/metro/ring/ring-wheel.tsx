import { Kbd } from "@nightshift/ui/components/kbd";
import { cn } from "@nightshift/ui/lib/utils";
import { type LucideIcon, PackageIcon } from "lucide-react";
import { OUTCOME_COLOR_STYLE } from "../../outcomes";
import type { Point, StationShape } from "../metro-model";
import { Mark } from "../station-mark";
import {
	type Aim,
	angleApart,
	type BandItem,
	type Picked,
	RING,
	RING_SLOTS,
	type RingChoice,
	type RingSlot,
	SLICE,
	sliceAngles,
	slotAngle,
	slotLabel,
	slotOf,
} from "./ring-model";

export const AIM_COLOR = OUTCOME_COLOR_STYLE.green.color;

const FAMILY_SPAN = 60;

export function polar(angle: number, reach: number): Point {
	const radians = (angle * Math.PI) / 180;
	return { x: Math.cos(radians) * reach, y: Math.sin(radians) * reach };
}

function sector(angle: number, span: number, inner: number, outer: number) {
	const a = polar(angle - span / 2, inner);
	const b = polar(angle - span / 2, outer);
	const c = polar(angle + span / 2, outer);
	const d = polar(angle + span / 2, inner);
	return `M${a.x},${a.y} L${b.x},${b.y} A${outer},${outer} 0 0 1 ${c.x},${c.y} L${d.x},${d.y} A${inner},${inner} 0 0 0 ${a.x},${a.y} Z`;
}

function arc(angle: number, span: number, reach: number) {
	const a = polar(angle - span / 2, reach);
	const b = polar(angle + span / 2, reach);
	return `M${a.x},${a.y} A${reach},${reach} 0 0 1 ${b.x},${b.y}`;
}

function Spoke({
	angle,
	from,
	to,
}: {
	angle: number;
	from: number;
	to: number;
}) {
	const a = polar(angle, from);
	const b = polar(angle, to);
	return <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--border)" />;
}

export type Peek = { choice: RingChoice; first: boolean; why: string };

export function Wheel({
	aim,
	page,
	pages,
	letters,
	result,
	peeks,
}: {
	aim: Aim;
	page: number;
	pages: readonly BandItem[][];
	letters: readonly string[];
	result: Picked;
	peeks: readonly Peek[];
}) {
	const size = RING.reach + 4;
	const open = aim.slot;
	const items = open ? (pages[page] ?? []) : [];
	const angles = open ? sliceAngles(open, items.length) : [];
	const shownPeeks = peeks.filter(
		(peek) =>
			open === null ||
			angleApart(slotAngle(slotOf(peek.choice)), slotAngle(open)) >=
				((items.length + 1) * SLICE) / 2,
	);
	return (
		<>
			<svg
				width={size * 2}
				height={size * 2}
				viewBox={`${-size} ${-size} ${size * 2} ${size * 2}`}
				className="pointer-events-none absolute overflow-visible"
				style={{ left: -size, top: -size }}
				aria-hidden="true"
			>
				<circle
					r={RING.family}
					fill="color-mix(in oklch, var(--popover) 94%, transparent)"
				/>
				{RING_SLOTS.map(({ slot, angle }) =>
					slot === open ? (
						<g key={slot}>
							<path
								d={sector(angle, FAMILY_SPAN, RING.hub, RING.family)}
								fill={`color-mix(in oklch, ${AIM_COLOR} 18%, transparent)`}
							/>
							<path
								d={arc(angle, FAMILY_SPAN, RING.family)}
								fill="none"
								stroke={AIM_COLOR}
								strokeWidth={4}
							/>
						</g>
					) : null,
				)}
				{RING_SLOTS.map(({ slot, angle }) => (
					<Spoke
						key={slot}
						angle={angle + FAMILY_SPAN / 2}
						from={RING.hub}
						to={RING.family}
					/>
				))}
				<circle r={RING.family} fill="none" stroke="var(--border)" />
				{shownPeeks.map((peek) => (
					<path
						key={peek.choice.key}
						d={sector(
							slotAngle(slotOf(peek.choice)),
							SLICE,
							RING.family + 6,
							RING.reach - 6,
						)}
						fill={
							peek.first
								? `color-mix(in oklch, ${AIM_COLOR} 14%, var(--popover))`
								: "color-mix(in oklch, var(--popover) 94%, transparent)"
						}
						stroke={peek.first ? AIM_COLOR : "var(--muted-foreground)"}
						strokeDasharray="4 4"
					>
						<title>{peek.why}</title>
					</path>
				))}
				{items.map((item, index) => {
					const on = sameItem(item, result);
					const guess =
						!on &&
						item.kind === "choice" &&
						peeks.some((peek) => peek.choice.key === item.choice.key);
					return (
						<path
							key={itemKey(item)}
							d={sector(angles[index] ?? 0, SLICE, RING.family, RING.reach)}
							fill={
								on
									? AIM_COLOR
									: "color-mix(in oklch, var(--popover) 94%, transparent)"
							}
							stroke={guess ? AIM_COLOR : "var(--border)"}
							strokeDasharray={guess ? "4 4" : undefined}
						/>
					);
				})}
				<circle
					r={RING.hub}
					fill="var(--background)"
					stroke="var(--border)"
					strokeWidth={2}
				/>
			</svg>
			{RING_SLOTS.map(({ slot, angle, key }) => (
				<FamilyMark
					key={slot}
					slot={slot}
					at={polar(angle, (RING.hub + RING.family) / 2)}
					hint={key}
				/>
			))}
			{items.map((item, index) => (
				<Label
					key={itemKey(item)}
					at={polar(angles[index] ?? 0, (RING.family + RING.reach) / 2)}
					icon={item.kind === "kits" ? PackageIcon : item.choice.icon}
					text={item.kind === "kits" ? "Kits" : item.choice.label}
					hint={letters[index] ?? ""}
					className={cn(sameItem(item, result) && "font-medium text-black")}
				/>
			))}
			{open && pages.length > 1 ? (
				<Dots slot={open} page={page} count={pages.length} />
			) : null}
			{shownPeeks.map((peek) => (
				<Label
					key={peek.choice.key}
					at={polar(
						slotAngle(slotOf(peek.choice)),
						(RING.family + RING.reach) / 2,
					)}
					icon={peek.choice.icon}
					text={peek.choice.label}
					hint={peek.first ? (open === null ? "Enter" : "") : "2nd"}
					className={peek.first ? "font-medium" : "text-muted-foreground"}
					color={peek.first ? AIM_COLOR : undefined}
				/>
			))}
		</>
	);
}

function Label({
	at,
	icon: Icon,
	text,
	hint,
	className,
	color,
}: {
	at: Point;
	icon: LucideIcon;
	text: string;
	hint: string;
	className?: string | undefined;
	color?: string | undefined;
}) {
	return (
		<span
			className={cn(
				"pointer-events-none absolute flex w-18 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5 text-center text-[11px] leading-tight",
				className,
			)}
			style={{ left: at.x, top: at.y, color }}
		>
			<Icon aria-hidden="true" className="size-4" />
			<span className="line-clamp-2">{text}</span>
			{hint ? <Kbd className="h-4 min-w-4 px-1 text-[10px]">{hint}</Kbd> : null}
		</span>
	);
}

function Dots({
	slot,
	page,
	count,
}: {
	slot: RingSlot;
	page: number;
	count: number;
}) {
	const at = polar(slotAngle(slot), RING.reach + 14);
	return (
		<span
			className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 gap-1"
			style={{ left: at.x, top: at.y }}
			role="img"
			aria-label={`Page ${page + 1} of ${count}`}
		>
			{Array.from({ length: count }, (_, index) => (
				<span
					key={index}
					className={cn(
						"size-1.5 rounded-full",
						index === page ? "bg-foreground" : "bg-muted-foreground/40",
					)}
				/>
			))}
		</span>
	);
}

export function Hub({
	title,
	label,
	line,
}: {
	title: string;
	label: string;
	line: string;
}) {
	return (
		<div
			className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center text-center"
			style={{ left: 0, top: 0, width: RING.hub * 2 - 16 }}
		>
			<span className="text-xs text-muted-foreground">{title}</span>
			<span className="text-sm leading-tight font-semibold">{label}</span>
			{line ? (
				<span className="text-[10px] leading-tight text-muted-foreground">
					{line}
				</span>
			) : null}
		</div>
	);
}

function itemKey(item: BandItem): string {
	return item.kind === "kits" ? "kits" : item.choice.key;
}

function sameItem(item: BandItem, result: Picked): boolean {
	if (result === null) return false;
	if (item.kind === "kits") return result.kind === "kits";
	return result.kind === "choice" && result.choice.key === item.choice.key;
}

const MARK_BOX = 24;
const MARK_SCALE = 0.6;

const FAMILY_SHAPE: Partial<Record<RingSlot, StationShape>> = {
	do: "stop",
	decide: "choice",
	end: "end",
	compose: "ring",
};

function FamilyMark({
	slot,
	at,
	hint,
}: {
	slot: RingSlot;
	at: Point;
	hint: string;
}) {
	const shape = FAMILY_SHAPE[slot];
	return (
		<span
			className="pointer-events-none absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-0.5"
			style={{ left: at.x, top: at.y }}
		>
			<svg
				width={MARK_BOX}
				height={MARK_BOX}
				viewBox={`${-MARK_BOX / 2} ${-MARK_BOX / 2} ${MARK_BOX} ${MARK_BOX}`}
				aria-hidden="true"
			>
				<g transform={`scale(${MARK_SCALE})`}>
					{shape ? (
						<Mark shape={shape} upright={false} />
					) : slot === "hold" ? (
						<rect
							x={-12}
							y={-9}
							width={24}
							height={18}
							rx={3}
							fill="var(--foreground)"
						/>
					) : (
						<path
							d="M0,-12 L10.5,-6 L10.5,6 L0,12 L-10.5,6 L-10.5,-6 Z"
							fill="var(--foreground)"
						/>
					)}
				</g>
			</svg>
			<span className="text-[11px] leading-tight">{slotLabel(slot)}</span>
			<Kbd className="h-4 min-w-4 px-1 text-[10px]">{hint}</Kbd>
		</span>
	);
}
