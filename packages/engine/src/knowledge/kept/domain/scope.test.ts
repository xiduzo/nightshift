import { describe, expect, test } from "bun:test";
import type { FlowSources, LearningScope } from "@nightshift/flows";
import { scopeExists, scopeUnknown } from "./scope";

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
