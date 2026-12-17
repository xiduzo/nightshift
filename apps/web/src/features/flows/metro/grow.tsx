import { type FlowNode, standInOutcomes } from "@nightshift/flows";
import { cn } from "@nightshift/ui/lib/utils";
import { PlusIcon } from "lucide-react";
import type { Ghost, MetroLine, MetroStation } from "./metro-model";
import type { RingPlace, RingStart } from "./ring";

export function placeOf(
	map: { lines: readonly MetroLine[] },
	names: ReadonlyMap<string, string>,
	ghost: Ghost,
	colorOf: (line: MetroLine) => string,
): RingPlace {
	const line = map.lines.find(
		(each) =>
			each.from === ghost.from &&
			each.edges.some((edge) => edge.outcome === ghost.outcome),
	);
	return {
		from: names.get(ghost.from) ?? ghost.from,
		outcome: ghost.outcome,
		next: line && !line.ghost ? (names.get(line.to) ?? line.to) : null,
		color: line ? colorOf(line) : "var(--muted-foreground)",
	};
}

const HOLD_MS = 300;
const DRAG_PX = 8;

function centreOf(element: HTMLElement) {
	const box = element.getBoundingClientRect();
	return { x: box.left + box.width / 2, y: box.top + box.height / 2 };
}

export function growFrom(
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

export function GhostStation({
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
