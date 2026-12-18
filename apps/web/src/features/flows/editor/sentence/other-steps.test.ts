import { describe, expect, test } from "bun:test";
import type { Flow } from "@nightshift/flows";
import { otherSteps } from "./other-steps";

const base = {
	nodes: [
		{ id: "a", type: "end", status: "done" },
		{ id: "b", type: "end", status: "done" },
	],
	edges: [],
} as unknown as Flow;

describe("a proposed change", () => {
	test("counts only the steps besides this one that change", () => {
		const after = {
			...base,
			nodes: [
				{ id: "a", type: "end", status: "failed" },
				{ id: "b", type: "end", status: "failed" },
				{ id: "c", type: "end", status: "done" },
			],
		} as unknown as Flow;
		expect(otherSteps(base, after, "a")).toBe(2);
	});

	test("counts nothing when only this step changes", () => {
		const after = {
			...base,
			nodes: [{ id: "a", type: "end", status: "failed" }, base.nodes[1]],
		} as unknown as Flow;
		expect(otherSteps(base, after, "a")).toBe(0);
	});
});
