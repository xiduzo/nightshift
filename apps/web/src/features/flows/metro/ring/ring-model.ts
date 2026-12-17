import { NODE_FAMILY_LABEL, type NodeFamily } from "@nightshift/flows";
import type { LucideIcon } from "lucide-react";

export type RingSlot = NodeFamily | "end";

export type RingChoice = {
	key: string;
	family: NodeFamily;
	label: string;
	icon: LucideIcon;
	kit: boolean;
	blurb: string;
};

export type BandItem =
	| { kind: "choice"; choice: RingChoice }
	| { kind: "kits" };

export const RING_SLOTS: readonly {
	slot: RingSlot;
	angle: number;
	key: string;
}[] = [
	{ slot: "do", angle: -90, key: "1" },
	{ slot: "decide", angle: -30, key: "2" },
	{ slot: "hold", angle: 30, key: "3" },
	{ slot: "end", angle: 90, key: "4" },
	{ slot: "compose", angle: 150, key: "5" },
	{ slot: "shape", angle: -150, key: "6" },
];

export const RING = { hub: 56, family: 128, band: 134, reach: 214 } as const;

export const SLICE = 25;
export const PAGE_SIZE = 5;

const END_KEY = "end";

export function slotLabel(slot: RingSlot): string {
	return slot === "end" ? "End" : NODE_FAMILY_LABEL[slot];
}

export function slotOf(choice: RingChoice): RingSlot {
	return choice.key === END_KEY ? "end" : choice.family;
}

export function slotAngle(slot: RingSlot): number {
	return RING_SLOTS.find((each) => each.slot === slot)?.angle ?? 0;
}

export function slotByKey(key: string): RingSlot | null {
	return RING_SLOTS.find((each) => each.key === key)?.slot ?? null;
}

export function bandPages(
	choices: readonly RingChoice[],
	slot: RingSlot,
): BandItem[][] {
	const mine = choices.filter((choice) => slotOf(choice) === slot);
	const nodes = mine
		.filter((choice) => !choice.kit)
		.map((choice): BandItem => ({ kind: "choice", choice }));
	const kits = mine
		.filter((choice) => choice.kit)
		.map((choice): BandItem => ({ kind: "choice", choice }));
	const front: BandItem[] =
		kits.length > 0 ? [...nodes, { kind: "kits" }] : nodes;
	return [...chunk(front), ...chunk(kits)];
}

function chunk(items: readonly BandItem[]): BandItem[][] {
	const pages: BandItem[][] = [];
	for (let at = 0; at < items.length; at += PAGE_SIZE)
		pages.push(items.slice(at, at + PAGE_SIZE));
	return pages;
}

export function kitsPage(pages: readonly BandItem[][]): number {
	const index = pages.findIndex((page) =>
		page.some((item) => item.kind === "kits"),
	);
	return index < 0 ? 0 : index + 1;
}

export function pageLetters(page: readonly BandItem[]): string[] {
	const used = new Set<string>();
	const reserved = page.some((item) => item.kind === "kits");
	if (reserved) used.add("k");
	return page.map((item) => {
		if (item.kind === "kits") return "K";
		const letters = item.choice.label.toLowerCase().replace(/[^a-z]/g, "");
		const letter = [...letters].find((each) => !used.has(each)) ?? "";
		used.add(letter);
		return letter.toUpperCase();
	});
}

export function sliceAngles(slot: RingSlot, count: number): number[] {
	const first = slotAngle(slot) - (SLICE * (count - 1)) / 2;
	return Array.from({ length: count }, (_, index) => first + SLICE * index);
}

export function litIn(
	choices: readonly RingChoice[],
	recent: readonly string[],
	guesses: readonly RingChoice[],
	slot: RingSlot,
): RingChoice | null {
	const guess = guesses.find((choice) => slotOf(choice) === slot);
	if (guess) return guess;
	const nodes = choices.filter(
		(choice) => !choice.kit && slotOf(choice) === slot,
	);
	for (const key of recent) {
		const found = nodes.find((choice) => choice.key === key);
		if (found) return found;
	}
	return nodes[0] ?? null;
}

export function defaultPick(
	choices: readonly RingChoice[],
	recent: readonly string[],
	guesses: readonly RingChoice[],
): { choice: RingChoice; guessed: boolean } | null {
	const guess = guesses[0];
	if (guess) return { choice: guess, guessed: true };
	for (const key of recent) {
		const found = choices.find((choice) => choice.key === key);
		if (found) return { choice: found, guessed: false };
	}
	return null;
}

export type Aim = { slot: RingSlot | null; page: number; item: number | null };

export const NO_AIM: Aim = { slot: null, page: 0, item: null };

export function placeOfChoice(
	pages: readonly BandItem[][],
	key: string | undefined,
): { page: number; item: number } | null {
	for (const [page, items] of pages.entries()) {
		const item = items.findIndex(
			(each) => each.kind === "choice" && each.choice.key === key,
		);
		if (item >= 0) return { page, item };
	}
	return null;
}

export function aimAt(
	at: { x: number; y: number },
	locked: { slot: RingSlot; page: number } | null,
	pages: (slot: RingSlot) => readonly BandItem[][],
): Aim {
	const reach = Math.hypot(at.x, at.y);
	if (reach < RING.hub) return NO_AIM;
	const angle = (Math.atan2(at.y, at.x) * 180) / Math.PI;
	if (reach < RING.family || locked === null)
		return { slot: nearestSlot(angle), page: 0, item: null };
	const count = pages(locked.slot)[locked.page]?.length ?? 0;
	if (count === 0) return { ...locked, item: null };
	const angles = sliceAngles(locked.slot, count);
	return { ...locked, item: nearestIndex(angles, angle) };
}

export type Picked =
	| { kind: "choice"; choice: RingChoice }
	| { kind: "kits" }
	| null;

export function picked(
	aim: Aim,
	pages: readonly BandItem[][],
	lit: RingChoice | null,
): Picked {
	if (aim.slot === null) return null;
	if (aim.item === null) return lit ? { kind: "choice", choice: lit } : null;
	return pages[aim.page]?.[aim.item] ?? null;
}

export function turnPage(
	pages: readonly BandItem[][],
	aim: Aim,
	step: 1 | -1,
): Aim {
	if (aim.slot === null || pages.length === 0) return aim;
	const page = (aim.page + step + pages.length) % pages.length;
	return { slot: aim.slot, page, item: 0 };
}

export function stepItem(
	pages: readonly BandItem[][],
	aim: Aim,
	step: 1 | -1,
): Aim {
	if (aim.slot === null) return aim;
	const flat = pages.flatMap((items, page) =>
		items.map((_, item) => ({ page, item })),
	);
	if (flat.length === 0) return aim;
	const now = Math.max(
		0,
		flat.findIndex((each) => each.page === aim.page && each.item === aim.item),
	);
	const next = flat[(now + step + flat.length) % flat.length] ?? flat[0];
	return { slot: aim.slot, page: next?.page ?? 0, item: next?.item ?? 0 };
}

export function angleApart(a: number, b: number): number {
	return Math.abs(((a - b + 540) % 360) - 180);
}

function nearestSlot(angle: number): RingSlot {
	const angles = RING_SLOTS.map((each) => each.angle);
	return RING_SLOTS[nearestIndex(angles, angle)]?.slot ?? "do";
}

function nearestIndex(angles: readonly number[], angle: number): number {
	let best = 0;
	let gap = Number.POSITIVE_INFINITY;
	angles.forEach((each, index) => {
		const apart = angleApart(angle, each);
		if (apart < gap) {
			gap = apart;
			best = index;
		}
	});
	return best;
}
