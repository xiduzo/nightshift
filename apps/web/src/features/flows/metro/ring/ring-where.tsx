import { Badge } from "@nightshift/ui/components/badge";
import { Kbd } from "@nightshift/ui/components/kbd";
import { cn } from "@nightshift/ui/lib/utils";
import { useLayoutEffect, useRef, useState } from "react";
import type { Point } from "../metro-model";
import { type Picked, RING, type RingSlot, slotLabel } from "./ring-model";
import { AIM_COLOR } from "./ring-wheel";

export type RingPlace = {
	from: string;
	outcome: string;
	next: string | null;
	color: string;
};

const EDGE = 8;
const WHERE_HEIGHT = 40;
const ABOVE = RING.reach + 24;
const LEGEND = RING.reach + 28;
const BELOW = RING.reach + 64;

export function Where({ place, center }: { place: RingPlace; center: Point }) {
	const strip = useRef<HTMLDivElement>(null);
	const [shift, setShift] = useState(0);
	useLayoutEffect(() => {
		const width = strip.current?.offsetWidth ?? 0;
		const left = center.x - width / 2;
		const right = center.x + width / 2;
		const room = window.innerWidth - EDGE;
		setShift(left < EDGE ? EDGE - left : right > room ? room - right : 0);
	}, [center]);
	const above = center.y - ABOVE - WHERE_HEIGHT > EDGE;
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
			style={{ left: shift, top: above ? -ABOVE : BELOW }}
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

export function Legend() {
	return (
		<span
			className="pointer-events-none absolute flex -translate-x-1/2 items-center gap-2 text-xs whitespace-nowrap text-muted-foreground"
			style={{ left: 0, top: LEGEND }}
		>
			<Kbd>1–6</Kbd> family <Kbd>A–Z</Kbd> node type <Kbd>Tab</Kbd> more{" "}
			<Kbd>Enter</Kbd> add
		</span>
	);
}

export function Flick({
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
				{result === null
					? ""
					: result.kind === "kits"
						? "Kits"
						: result.choice.label}
			</Badge>
		</>
	);
}
