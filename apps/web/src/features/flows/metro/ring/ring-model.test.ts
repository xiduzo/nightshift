import { describe, expect, test } from "bun:test";
import { BotIcon } from "lucide-react";
import {
	aimAt,
	arcAngles,
	keyedAim,
	lastIn,
	nextItem,
	picked,
	RING,
	type RingChoice,
	slotItems,
} from "./ring-model";

const choice = (
	key: string,
	family: RingChoice["family"],
	kit = false,
): RingChoice => ({ key, family, label: key, icon: BotIcon, kit });

const CHOICES = [
	choice("agent", "do"),
	choice("command", "do"),
	choice("tool", "do"),
	choice("kit:create-branch", "do", true),
	choice("gate", "decide"),
	choice("branch", "decide"),
	choice("call", "compose"),
	choice("end", "compose"),
];

const toward = (degrees: number, reach: number) => ({
	x: Math.cos((degrees * Math.PI) / 180) * reach,
	y: Math.sin((degrees * Math.PI) / 180) * reach,
});

describe("the ring", () => {
	test("a shaky hand inside the small circle picks nothing", () => {
		expect(aimAt({ x: 5, y: -8 }, null, CHOICES)).toEqual({
			slot: null,
			item: null,
		});
	});

	test("the direction picks the family, in fixed places", () => {
		expect(aimAt(toward(-55, 60), null, CHOICES).slot).toBe("decide");
		expect(aimAt(toward(10, 60), null, CHOICES).slot).toBe("do");
		expect(aimAt(toward(178, 60), null, CHOICES).slot).toBe("end");
		expect(aimAt(toward(-125, 60), null, CHOICES).slot).toBe("hold");
	});

	test("End gets its own slot, apart from Compose", () => {
		expect(slotItems(CHOICES, "end").map((item) => item.kind)).toEqual([
			"choice",
		]);
		expect(
			slotItems(CHOICES, "compose").flatMap((item) =>
				item.kind === "choice" ? [item.choice.key] : [],
			),
		).toEqual(["call"]);
	});

	test("letting go in a family gives the node picked there last time", () => {
		const aim = aimAt(toward(-60, 60), null, CHOICES);
		const result = picked(aim, CHOICES, ["agent", "branch"]);
		expect(result?.kind === "choice" && result.choice.key).toBe("branch");
		expect(lastIn(CHOICES, [], "decide")?.key).toBe("gate");
	});

	test("further out, the node types open on an arc in the same direction", () => {
		const angles = arcAngles("do", 4);
		expect(angles[0]).toBeLessThan(0);
		expect(angles[3]).toBeGreaterThan(0);
		const aim = aimAt(toward(angles[1] ?? 0, RING.arc), "do", CHOICES);
		const result = picked(aim, CHOICES, []);
		expect(result?.kind === "choice" && result.choice.key).toBe("command");
	});

	test("the family stays once the move leaves the ring", () => {
		const angles = arcAngles("do", 4);
		const aim = aimAt(toward(angles[0] ?? 0, RING.arc), "do", CHOICES);
		expect(aim.slot).toBe("do");
	});

	test("kits become a list at the end of the arc", () => {
		const items = slotItems(CHOICES, "do");
		expect(items.at(-1)).toEqual({ kind: "kits", slot: "do" });
		expect(picked({ slot: "do", item: 3 }, CHOICES, [])).toEqual({
			kind: "kits",
			slot: "do",
		});
	});

	test("Tab goes through the node types of the family in place", () => {
		const start = keyedAim(CHOICES, ["command"], "do");
		expect(start.item).toBe(1);
		const next = nextItem(CHOICES, ["command"], start, 1);
		expect(next.item).toBe(2);
		expect(nextItem(CHOICES, [], { slot: "do", item: 3 }, 1).item).toBe(0);
	});
});
