import { describe, expect, test } from "bun:test";
import { BotIcon } from "lucide-react";
import {
	aimAt,
	bandPages,
	defaultPick,
	kitsPage,
	litIn,
	pageLetters,
	picked,
	RING,
	type RingChoice,
	type RingSlot,
	sliceAngles,
	stepItem,
	turnPage,
} from "./ring-model";

const choice = (
	key: string,
	family: RingChoice["family"],
	kit = false,
	label = key,
): RingChoice => ({ key, family, label, icon: BotIcon, kit, blurb: "" });

const CHOICES = [
	choice("agent", "do", false, "Agent"),
	choice("command", "do", false, "Command"),
	choice("tool", "do", false, "Tool"),
	choice("web-request", "do", false, "Web request"),
	...Array.from({ length: 7 }, (_, index) =>
		choice(`kit:do-${index}`, "do", true),
	),
	choice("gate", "decide"),
	choice("branch", "decide"),
	choice("call", "compose"),
	choice("end", "compose"),
];

const pagesOf = (slot: RingSlot) => bandPages(CHOICES, slot);

const toward = (degrees: number, reach: number) => ({
	x: Math.cos((degrees * Math.PI) / 180) * reach,
	y: Math.sin((degrees * Math.PI) / 180) * reach,
});

const keyOf = (item: ReturnType<typeof picked>) =>
	item?.kind === "choice" ? item.choice.key : item?.kind;

describe("the first ring", () => {
	test("the hub picks nothing, so a shaky hand is safe", () => {
		expect(aimAt({ x: 10, y: -30 }, null, pagesOf).slot).toBeNull();
	});

	test("the direction picks the family, in fixed places", () => {
		expect(aimAt(toward(-90, 90), null, pagesOf).slot).toBe("do");
		expect(aimAt(toward(-25, 90), null, pagesOf).slot).toBe("decide");
		expect(aimAt(toward(90, 90), null, pagesOf).slot).toBe("end");
		expect(aimAt(toward(-150, 90), null, pagesOf).slot).toBe("shape");
	});

	test("inside the first ring, the family gives its lit node", () => {
		const aim = aimAt(toward(-30, 90), null, pagesOf);
		const lit = litIn(CHOICES, ["agent", "branch"], [], "decide");
		expect(keyOf(picked(aim, pagesOf("decide"), lit))).toBe("branch");
	});

	test("a guess lights its slice before your last pick", () => {
		const gate = CHOICES.filter((each) => each.key === "gate");
		expect(litIn(CHOICES, ["branch"], gate, "decide")?.key).toBe("gate");
		expect(defaultPick(CHOICES, ["branch"], gate)?.guessed).toBe(true);
		expect(defaultPick(CHOICES, ["branch"], [])).toEqual({
			choice: CHOICES.find((each) => each.key === "branch") as RingChoice,
			guessed: false,
		});
	});
});

describe("the second ring", () => {
	test("End gets its own slot, apart from Compose", () => {
		expect(pagesOf("end").flat().map(keyOf)).toEqual(["end"]);
		expect(pagesOf("compose").flat().map(keyOf)).toEqual(["call"]);
	});

	test("a band holds five slices of 25 degrees, centred on the family", () => {
		expect(sliceAngles("do", 5)).toEqual([-140, -115, -90, -65, -40]);
	});

	test("past the first ring, the family holds and the angle picks a node", () => {
		const locked = { slot: "do" as const, page: 0 };
		const aim = aimAt(toward(-115, RING.family + 20), locked, pagesOf);
		expect(aim.slot).toBe("do");
		expect(keyOf(picked(aim, pagesOf("do"), null))).toBe("command");
		const far = aimAt(toward(-5, RING.family + 20), locked, pagesOf);
		expect(far.slot).toBe("do");
		expect(keyOf(picked(far, pagesOf("do"), null))).toBe("kits");
	});

	test("kits do not open a third ring: they are the next pages", () => {
		const pages = pagesOf("do");
		expect(pages.map((page) => page.length)).toEqual([5, 5, 2]);
		expect(kitsPage(pages)).toBe(1);
		expect(turnPage(pages, { slot: "do", page: 2, item: 0 }, 1).page).toBe(0);
	});

	test("each slice gets a letter of its own", () => {
		expect(pageLetters(pagesOf("do")[0] ?? [])).toEqual([
			"A",
			"C",
			"T",
			"W",
			"K",
		]);
	});

	test("the arrows step through the slices, across pages", () => {
		const next = stepItem(pagesOf("do"), { slot: "do", page: 0, item: 4 }, 1);
		expect(next).toEqual({ slot: "do", page: 1, item: 0 });
	});
});
