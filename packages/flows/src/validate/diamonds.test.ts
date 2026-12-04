import { describe, expect, test } from "bun:test";
import { FLOW_VERSION } from "../flow";
import { validateFlow } from "./flow";
import type { FlowIssue } from "./issues";
import {
	type FlowSources,
	listFlowSources,
	loadFlowSource,
	parsedFlows,
} from "./sources";

const call = (id: string, called: string) => ({
	id,
	type: "call",
	position: { x: 0, y: 0 },
	flow: called,
	inputs: {},
});

const edge = (id: string, from: string, to: string) => ({
	id,
	from,
	outcome: "pass",
	to,
});

const flow = (nodes: unknown[], edges: unknown[], start: string) => ({
	version: FLOW_VERSION,
	inputs: [],
	outputs: [],
	start,
	nodes,
	edges,
});

const diamond = (): FlowSources => ({
	top: {
		json: flow(
			[call("left", "b"), call("right", "c"), call("both", "d")],
			[edge("l-r", "left", "right"), edge("r-b", "right", "both")],
			"left",
		),
	},
	b: { json: flow([call("down", "d")], [], "down") },
	c: {
		json: flow(
			[call("down", "d"), call("again", "d")],
			[edge("d-a", "down", "again")],
			"down",
		),
	},
	d: {
		json: flow(
			[call("leaf", "leaf"), call("back", "b")],
			[edge("l-b", "leaf", "back")],
			"leaf",
		),
	},
	leaf: {
		json: flow(
			[
				{
					id: "worker",
					type: "command",
					position: { x: 0, y: 0 },
					command: "true",
				},
			],
			[edge("lost", "worker", "ghost")],
			"gone",
		),
	},
});

const error = (message: string, nodeId?: string): FlowIssue => ({
	severity: "error",
	message,
	...(nodeId === undefined ? {} : { nodeId }),
});

const expected: Record<string, FlowIssue[]> = {
	top: [
		error('Flow "b" of Subflow node "left" has 2 errors.', "left"),
		error('Flow "c" of Subflow node "right" has 2 errors.', "right"),
		error('Flow "d" of Subflow node "both" has 2 errors.', "both"),
	],
	b: [
		error(
			'Subflow node "down" runs flow "d", which runs this flow again: b → d → b. A flow cannot contain itself.',
			"down",
		),
		error('Flow "d" of Subflow node "down" has 1 error.', "down"),
	],
	c: [
		error('Flow "d" of Subflow node "down" has 2 errors.', "down"),
		error('Flow "d" of Subflow node "again" has 2 errors.', "again"),
	],
	d: [
		error('Flow "leaf" of Subflow node "leaf" has 2 errors.', "leaf"),
		error(
			'Subflow node "back" runs flow "b", which runs this flow again: d → b → d. A flow cannot contain itself.',
			"back",
		),
	],
	leaf: [
		error(
			'The start node "gone" does not exist. Choose another start node.',
			"gone",
		),
		{
			severity: "error",
			message: 'Edge "lost" goes to "ghost", but the flow has no node "ghost".',
			edgeId: "lost",
		},
	],
};

describe("flows that share called flows", () => {
	test("a called flow counts the errors of its own place in the chain", () => {
		const flows = parsedFlows(diamond());
		for (const [name, issues] of Object.entries(expected)) {
			const checked = flows[name];
			if (!checked) throw new Error(`${name} did not read`);
			expect(validateFlow(checked, { flows, name })).toEqual(issues);
		}
	});

	test("the Flows page shows what each flow shows on its own", () => {
		const sources = diamond();
		expect(
			listFlowSources(sources).map(({ name, errorCount, callers }) => ({
				name,
				errorCount,
				callers,
			})),
		).toEqual([
			{ name: "b", errorCount: 2, callers: ["d", "top"] },
			{ name: "c", errorCount: 2, callers: ["top"] },
			{ name: "d", errorCount: 2, callers: ["b", "c", "top"] },
			{ name: "leaf", errorCount: 2, callers: ["d"] },
			{ name: "top", errorCount: 3, callers: [] },
		]);
		for (const [name, issues] of Object.entries(expected)) {
			expect(loadFlowSource(sources, name).issues).toEqual(issues);
		}
	});
});

describe("checks of the same project, one edit after the other", () => {
	const looped = (): FlowSources => ({
		open: {
			json: {
				...flow([call("c", "back")], [], "c"),
				inputs: [{ name: "topic", type: "text" }],
			},
		},
		back: {
			json: flow([{ ...call("e", "open"), inputs: { topic: "x" } }], [], "e"),
		},
	});
	const unknownInput = 'Flow "back" of Subflow node "c" has 1 error.';

	test("a called flow that runs the open flow again sees each edit of it", () => {
		const flows = parsedFlows(looped());
		const open = flows.open;
		if (!open) throw new Error("open did not read");
		const dropped = { ...open, inputs: [] };
		const before = validateFlow(open, { flows, name: "open" });
		const after = validateFlow(dropped, { flows, name: "open" });
		expect(before.map((issue) => issue.message)).not.toContain(unknownInput);
		expect(after.map((issue) => issue.message)).toContain(unknownInput);
		expect(after).toEqual(
			validateFlow(dropped, { flows: { ...flows }, name: "open" }),
		);
	});

	test("the diamond gives the same issues when its checks run again", () => {
		const flows = parsedFlows(diamond());
		for (let round = 0; round < 2; round++) {
			for (const [name, issues] of Object.entries(expected)) {
				const checked = flows[name];
				if (!checked) throw new Error(`${name} did not read`);
				expect(validateFlow({ ...checked }, { flows, name })).toEqual(issues);
			}
		}
	});
});
