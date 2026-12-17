import { describe, expect, test } from "bun:test";
import { BotIcon } from "lucide-react";
import type { RingChoice } from "./ring-model";
import { shapeOfPick } from "./ring-wheel";

const pick = (
	key: string,
	family: RingChoice["family"],
	kit = false,
): Parameters<typeof shapeOfPick>[0] => ({
	kind: "choice",
	choice: { key, family, label: key, icon: BotIcon, kit, blurb: "" },
});

describe("the hub", () => {
	test("shows the station the new step becomes on the map", () => {
		expect(shapeOfPick(pick("agent", "do"))).toBe("stop");
		expect(shapeOfPick(pick("gate", "decide"))).toBe("choice");
		expect(shapeOfPick(pick("end", "compose"))).toBe("end");
		expect(shapeOfPick(pick("kit:x", "do", true))).toBe("ring");
		expect(shapeOfPick(null)).toBe("ghost");
	});
});
