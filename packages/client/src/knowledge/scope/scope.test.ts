import { describe, expect, test } from "bun:test";
import type { Flow, ProjectFlowMap } from "@nightshift/flows";

import {
	scopeGoneWords,
	scopeKey,
	scopeKnown,
	scopePlaces,
	scopeWords,
} from "./scope";

/** A flow with only what the scope words read: the nodes, their type, label and called flow. */
function flow(
	nodes: { id: string; type: string; label?: string; flow?: string }[],
): Flow {
	return { nodes } as unknown as Flow;
}

const flows: ProjectFlowMap = {
	nightly: flow([
		{ id: "fetch", type: "command", label: "Fetch the feed" },
		{ id: "write", type: "agent", label: "Write the report" },
		{ id: "review", type: "call", label: "Review", flow: "check" },
	]),
	check: flow([{ id: "fix", type: "agent" }]),
	broken: null,
};

describe("where a note applies", () => {
	test("says the project, the flow, or the step by the labels of its nodes", () => {
		expect(scopeWords({ kind: "project" }, flows)).toBe("The whole project");
		expect(scopeWords({ kind: "flow", flow: "nightly" }, flows)).toBe(
			"The flow nightly",
		);
		expect(
			scopeWords({ kind: "node", flow: "nightly", node: "write" }, flows),
		).toBe("The step Write the report in nightly");
		expect(
			scopeWords({ kind: "node", flow: "nightly", node: "review/fix" }, flows),
		).toBe("The step Review › fix in nightly");
	});

	test("names a step by its path while the flows load, and when it is gone", () => {
		const gone = { kind: "node", flow: "nightly", node: "old/step" } as const;
		expect(scopeWords(gone, undefined)).toBe("The step old › step in nightly");
		expect(scopeWords(gone, flows)).toBe("The step old › step in nightly");
	});

	test("knows a flow and a step the project has, and no other", () => {
		expect(scopeKnown({ kind: "project" }, flows)).toBe(true);
		expect(scopeKnown({ kind: "flow", flow: "broken" }, flows)).toBe(true);
		expect(scopeKnown({ kind: "flow", flow: "gone" }, flows)).toBe(false);
		expect(
			scopeKnown({ kind: "node", flow: "nightly", node: "fetch" }, flows),
		).toBe(true);
		expect(
			scopeKnown({ kind: "node", flow: "nightly", node: "review/fix" }, flows),
		).toBe(true);
		expect(
			scopeKnown({ kind: "node", flow: "nightly", node: "review/no" }, flows),
		).toBe(false);
		expect(scopeKnown({ kind: "flow", flow: "gone" }, undefined)).toBe(true);
	});

	test("says what is gone", () => {
		expect(scopeGoneWords({ kind: "flow", flow: "nightly" }, flows)).toBeNull();
		expect(scopeGoneWords({ kind: "flow", flow: "gone" }, flows)).toBe(
			"The flow gone no longer exists.",
		);
		expect(
			scopeGoneWords({ kind: "node", flow: "gone", node: "fix" }, flows),
		).toBe("The flow gone no longer exists.");
		expect(
			scopeGoneWords({ kind: "node", flow: "nightly", node: "old" }, flows),
		).toBe("The flow nightly no longer has this step.");
	});

	test("lists each flow with its Agent steps, also those of the flows it runs", () => {
		expect(scopePlaces(flows)).toEqual([
			{ flow: "broken", steps: [] },
			{ flow: "check", steps: [{ node: "fix", label: "fix" }] },
			{
				flow: "nightly",
				steps: [
					{ node: "write", label: "Write the report" },
					{ node: "review/fix", label: "Review › fix" },
				],
			},
		]);
	});

	test("stops at a flow that runs itself", () => {
		const loop: ProjectFlowMap = {
			loop: flow([
				{ id: "again", type: "call", flow: "loop" },
				{ id: "work", type: "agent" },
			]),
		};
		expect(scopePlaces(loop)).toEqual([
			{ flow: "loop", steps: [{ node: "work", label: "work" }] },
		]);
	});

	test("gives each scope its own key", () => {
		expect(scopeKey({ kind: "project" })).toBe("project");
		expect(scopeKey({ kind: "flow", flow: "nightly" })).toBe("flow:nightly");
		expect(scopeKey({ kind: "node", flow: "nightly", node: "a/b" })).toBe(
			"node:nightly:a/b",
		);
	});
});
