import { describe, expect, test } from "bun:test";
import { planLoops } from "./loops";

describe("routes back", () => {
	test("the shallower of two routes back over the same span runs inside", () => {
		const near = { key: "near", from: { x: 500, y: 130 }, to: { x: 0, y: 0 } };
		const deep = { key: "deep", from: { x: 500, y: 260 }, to: { x: 0, y: 0 } };
		const places = [near.from, deep.from, near.to].map((at) => ({
			...at,
			dashed: false,
		}));
		const main = [
			{ x: 0, y: 0 },
			{ x: 1000, y: 0 },
		];
		const plans = planLoops([deep, near], places, [main], 10);
		expect(plans.get("near")?.level).toBeLessThan(deep.from.y);
	});
});
