import { describe, expect, test } from "bun:test";
import type { Flow } from "@nightshift/flows";
import { LayoutCache } from "./layout-cache";
import { renovate } from "./test-support";

function withNode(flow: Flow, id: string, change: object): Flow {
	return {
		...flow,
		nodes: flow.nodes.map((node) =>
			node.id === id ? ({ ...node, ...change } as typeof node) : node,
		),
	};
}

describe("LayoutCache", () => {
	test("a new command keeps the map", () => {
		const cache = new LayoutCache();
		const map = cache.of(renovate, undefined, true);
		const edited = withNode(renovate, "review", { command: "echo review" });
		expect(cache.of(edited, undefined, true)).toBe(map);
	});

	test("a new name draws the map again", () => {
		const cache = new LayoutCache();
		const map = cache.of(renovate, undefined, true);
		const renamed = withNode(renovate, "review", { label: "Review the work" });
		expect(cache.of(renamed, undefined, true)).not.toBe(map);
	});

	test("a new line draws the map again", () => {
		const cache = new LayoutCache();
		const map = cache.of(renovate, undefined, true);
		const joined = {
			...renovate,
			edges: [
				...renovate.edges,
				{ id: "fix-fail", from: "fix", outcome: "fail", to: "report" },
			],
		};
		expect(cache.of(joined, undefined, true)).not.toBe(map);
	});

	test("new traffic draws the map again", () => {
		const cache = new LayoutCache();
		const map = cache.of(renovate, undefined, true);
		const traffic = { edges: new Map([["review-pass-merge", 3]]) };
		expect(cache.of(renovate, traffic, true)).not.toBe(map);
	});
});
