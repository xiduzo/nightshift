import { describe, expect, test } from "bun:test";
import type { LearningScope } from "@nightshift/flows";
import { knownLine, learnedScope } from "./scope";
import type { LearningStep } from "./signals";

const OF_FLOW: LearningScope = { kind: "flow", flow: "nightly" };
const OF_NODE: LearningScope = {
	kind: "node",
	flow: "nightly",
	node: "review/fix",
};

const step = (
	id: string,
	nodeId: string,
	parentStepId?: string,
): LearningStep => ({
	id,
	nodeId,
	nodeType: "command",
	visit: 1,
	startedAt: 1,
	endedAt: 2,
	outcome: "pass",
	outputs: {},
	error: null,
	scope: parentStepId ? { parentStepId, itemId: null } : null,
	gate: null,
});

describe("the scope of a note the Learner proposes", () => {
	const run = {
		flowName: "nightly",
		steps: [step("s1", "check"), step("s2", "review"), step("s3", "fix", "s2")],
	};

	test("the flow of the run, also when the Learner names none", () => {
		expect(learnedScope(run, {})).toEqual(OF_FLOW);
		expect(learnedScope(run, { scope: "flow" })).toEqual(OF_FLOW);
	});

	test("the project when it says so, and for a quick run whatever it says", () => {
		expect(learnedScope(run, { scope: "project" })).toEqual({
			kind: "project",
		});
		expect(
			learnedScope({ ...run, flowName: null }, { scope: "node", node: "fix" }),
		).toEqual({ kind: "project" });
	});

	test("a node by its path through the Subflow nodes its step ran in", () => {
		expect(learnedScope(run, { scope: "node", node: "fix" })).toEqual(OF_NODE);
		expect(learnedScope(run, { scope: "node", node: "check" })).toEqual({
			kind: "node",
			flow: "nightly",
			node: "check",
		});
	});

	test("a node the run has no step of, or no node at all, gives the flow", () => {
		expect(learnedScope(run, { scope: "node", node: "deploy" })).toEqual(
			OF_FLOW,
		);
		expect(learnedScope(run, { scope: "node" })).toEqual(OF_FLOW);
	});
});

describe("a note as the Learner reads the notes the project has", () => {
	test("says its scope in front, and nothing for the project", () => {
		expect(knownLine("One.", { kind: "project" })).toBe("One.");
		expect(knownLine("One.", OF_FLOW)).toBe("[flow nightly] One.");
		expect(knownLine("One.", OF_NODE)).toBe(
			"[node review/fix of flow nightly] One.",
		);
	});
});
