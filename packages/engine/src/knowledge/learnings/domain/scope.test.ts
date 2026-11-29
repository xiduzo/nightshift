import { describe, expect, test } from "bun:test";
import type { FlowSources, LearningScope } from "@nightshift/flows";
import { knownLine, learnedScope, scopeExists, scopeUnknown } from "./scope";
import type { LearningStep } from "./signals";

const node = (id: string, extra: object) => ({
	id,
	position: { x: 0, y: 0 },
	...extra,
});

/** `nightly` has the nodes `check` and `review`: a Subflow of `fixes`, which has the node `fix`. */
const PROJECT_FLOWS: FlowSources = {
	nightly: {
		json: {
			version: 9,
			start: "check",
			nodes: [
				node("check", { type: "command", command: "true" }),
				node("review", { type: "call", flow: "fixes" }),
			],
			edges: [],
		},
	},
	fixes: {
		json: {
			version: 9,
			start: "fix",
			nodes: [node("fix", { type: "command", command: "true" })],
			edges: [],
		},
	},
};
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

describe("whether the project has what a scope names", () => {
	test("the project, a flow of it, and a node of that flow, through its Subflow nodes too", () => {
		expect(scopeExists({ kind: "project" }, {})).toBe(true);
		expect(scopeExists(OF_FLOW, PROJECT_FLOWS)).toBe(true);
		expect(scopeExists(OF_NODE, PROJECT_FLOWS)).toBe(true);
		expect(
			scopeExists(
				{ kind: "node", flow: "nightly", node: "check" },
				PROJECT_FLOWS,
			),
		).toBe(true);
	});

	test.each([
		["a flow the project does not have", { kind: "flow", flow: "weekly" }],
		["a name that is no flow's", { kind: "flow", flow: "../nightly" }],
		["a name of every object", { kind: "flow", flow: "constructor" }],
		[
			"a node the flow does not have",
			{ kind: "node", flow: "nightly", node: "fix" },
		],
		[
			"a node under a node that is no Subflow",
			{ kind: "node", flow: "nightly", node: "check/fix" },
		],
		[
			"a node the Subflow's flow does not have",
			{ kind: "node", flow: "nightly", node: "review/check" },
		],
		[
			"a node of a flow that does not parse",
			{ kind: "node", flow: "broken", node: "fix" },
		],
	] as const)("not %s", (_, scope) => {
		const sources = { ...PROJECT_FLOWS, broken: { jsonError: "No JSON." } };
		expect(scopeExists(scope, sources)).toBe(false);
	});

	test("the refusal says what is missing, and what to choose", () => {
		expect(scopeUnknown({ kind: "flow", flow: "weekly" })).toMatchObject({
			kind: "invalid",
			message:
				'This project has no flow "weekly". Choose a flow of the project, or the project.',
		});
		expect(scopeUnknown(OF_NODE).message).toBe(
			'The flow "nightly" has no node "review/fix". Choose a node of the flow, the flow or the project.',
		);
	});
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
