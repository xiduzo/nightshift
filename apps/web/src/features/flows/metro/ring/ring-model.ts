import { NODE_FAMILY_LABEL, type NodeFamily } from "@nightshift/flows";
import type { LucideIcon } from "lucide-react";

export type RingSlot = NodeFamily | "end";

export type RingChoice = {
	key: string;
	family: NodeFamily;
	label: string;
	icon: LucideIcon;
	kit: boolean;
};

export type RingItem =
	| { kind: "choice"; choice: RingChoice }
	| { kind: "kits"; slot: RingSlot };

export const RING_SLOTS: readonly {
	slot: RingSlot;
	angle: number;
	key: string;
}[] = [
	{ slot: "do", angle: 0, key: "1" },
	{ slot: "decide", angle: -60, key: "2" },
	{ slot: "hold", angle: -120, key: "3" },
	{ slot: "end", angle: 180, key: "4" },
	{ slot: "compose", angle: 120, key: "5" },
	{ slot: "shape", angle: 60, key: "6" },
];

export const RING = { dead: 22, family: 70, disc: 112, arc: 172 } as const;

const END_KEY = "end";
const ARC_STEP = 24;
const ARC_SPREAD = 160;

export function slotLabel(slot: RingSlot): string {
	return slot === "end" ? "End" : NODE_FAMILY_LABEL[slot];
}

export function slotOf(choice: RingChoice): RingSlot {
	return choice.key === END_KEY ? "end" : choice.family;
}

export function slotAngle(slot: RingSlot): number {
	return RING_SLOTS.find((each) => each.slot === slot)?.angle ?? 0;
}

export function slotItems(
	choices: readonly RingChoice[],
	slot: RingSlot,
): RingItem[] {
	const mine = choices.filter((choice) => slotOf(choice) === slot);
	const nodes = mine
		.filter((choice) => !choice.kit)
		.map((choice): RingItem => ({ kind: "choice", choice }));
	return mine.some((choice) => choice.kit)
		? [...nodes, { kind: "kits", slot }]
		: nodes;
}

export function slotKits(
	choices: readonly RingChoice[],
	slot: RingSlot,
): RingChoice[] {
	return choices.filter((choice) => choice.kit && slotOf(choice) === slot);
}

export function lastIn(
	choices: readonly RingChoice[],
	recent: readonly string[],
	slot: RingSlot,
): RingChoice | null {
	const nodes = choices.filter(
		(choice) => !choice.kit && slotOf(choice) === slot,
	);
	for (const key of recent) {
		const found = nodes.find((choice) => choice.key === key);
		if (found) return found;
	}
	return nodes[0] ?? null;
}

export function arcAngles(slot: RingSlot, count: number): number[] {
	const step = count > 1 ? Math.min(ARC_STEP, ARC_SPREAD / (count - 1)) : 0;
	const first = slotAngle(slot) - (step * (count - 1)) / 2;
	return Array.from({ length: count }, (_, index) => first + step * index);
}

export type Aim = { slot: RingSlot | null; item: number | null };

export const NO_AIM: Aim = { slot: null, item: null };

export function aimAt(
	at: { x: number; y: number },
	locked: RingSlot | null,
	choices: readonly RingChoice[],
): Aim {
	const reach = Math.hypot(at.x, at.y);
	if (reach < RING.dead) return NO_AIM;
	const angle = (Math.atan2(at.y, at.x) * 180) / Math.PI;
	if (reach < RING.disc || locked === null)
		return { slot: nearestSlot(angle), item: null };
	const angles = arcAngles(locked, slotItems(choices, locked).length);
	const item = nearestIndex(angles, angle);
	return { slot: locked, item };
}

export type Picked =
	| { kind: "choice"; choice: RingChoice }
	| { kind: "kits"; slot: RingSlot }
	| null;

export function picked(
	aim: Aim,
	choices: readonly RingChoice[],
	recent: readonly string[],
): Picked {
	if (aim.slot === null) return null;
	if (aim.item === null) {
		const last = lastIn(choices, recent, aim.slot);
		return last ? { kind: "choice", choice: last } : null;
	}
	return slotItems(choices, aim.slot)[aim.item] ?? null;
}

export function slotByKey(key: string): RingSlot | null {
	return RING_SLOTS.find((each) => each.key === key)?.slot ?? null;
}

export function nextItem(
	choices: readonly RingChoice[],
	recent: readonly string[],
	aim: Aim,
	step: 1 | -1,
): Aim {
	if (aim.slot === null) return aim;
	const items = slotItems(choices, aim.slot);
	if (items.length === 0) return aim;
	const last = lastIn(choices, recent, aim.slot);
	const from =
		aim.item ??
		Math.max(
			0,
			items.findIndex(
				(item) => item.kind === "choice" && item.choice.key === last?.key,
			),
		);
	return {
		slot: aim.slot,
		item: (from + step + items.length) % items.length,
	};
}

export function keyedAim(
	choices: readonly RingChoice[],
	recent: readonly string[],
	slot: RingSlot,
): Aim {
	const last = lastIn(choices, recent, slot);
	const index = slotItems(choices, slot).findIndex(
		(item) => item.kind === "choice" && item.choice.key === last?.key,
	);
	return { slot, item: index < 0 ? null : index };
}

function nearestSlot(angle: number): RingSlot {
	const angles = RING_SLOTS.map((each) => each.angle);
	return RING_SLOTS[nearestIndex(angles, angle)]?.slot ?? "do";
}

function nearestIndex(angles: readonly number[], angle: number): number {
	let best = 0;
	let gap = Number.POSITIVE_INFINITY;
	angles.forEach((each, index) => {
		const apart = Math.abs(((angle - each + 540) % 360) - 180);
		if (apart < gap) {
			gap = apart;
			best = index;
		}
	});
	return best;
}
