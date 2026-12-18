import { afterAll, afterEach, describe, expect, mock, test } from "bun:test";
import {
	addNode,
	type Flow,
	type FlowNode,
	type NewNodeKind,
	newFlow,
} from "@nightshift/flows";

const realFetch = globalThis.fetch;
globalThis.fetch = (() => new Promise(() => {})) as unknown as typeof fetch;
mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));

const { cleanup, render } = await import("@testing-library/react");
const { QueryClient, QueryClientProvider } = await import(
	"@tanstack/react-query"
);
const { sentenceOf } = await import("../sentence-of");
const { PartEditor } = await import("./part-editor");
const { fullTextOf } = await import("../full-text");
const { goTo } = await import("./outcome-lines");

afterEach(cleanup);
afterAll(() => {
	globalThis.fetch = realFetch;
});

const KINDS: NewNodeKind[] = [
	"agent",
	"command",
	"tool",
	"web-request",
	"gate",
	"branch",
	"decision",
	"value",
	"convert",
	"since-last-run",
	"wait",
	"lease",
	"service",
	"call",
	"join",
	"end",
];

function flowOf(kind: NewNodeKind): { flow: Flow; node: FlowNode } {
	const { flow, id } = addNode(newFlow(), kind, { x: 0, y: 0 });
	const node = flow.nodes.find((each) => each.id === id);
	if (!node) throw new Error(kind);
	return { flow, node };
}

function partKeys(flow: Flow, node: FlowNode): string[] {
	return sentenceOf(node, {
		flow,
		facts: undefined,
		profileName: () => undefined,
		look: new Set(),
	})
		.flat()
		.flatMap((word) => (typeof word === "string" ? [] : [word.key]));
}

function variant(kind: NewNodeKind, change: Record<string, unknown>) {
	const { flow, node } = flowOf(kind);
	const changed = { ...node, ...change } as FlowNode;
	return {
		flow: {
			...flow,
			nodes: flow.nodes.map((each) => (each.id === node.id ? changed : each)),
		},
		node: changed,
	};
}

const CASES: [string, { flow: Flow; node: FlowNode }][] = [
	...KINDS.map((kind): [string, { flow: Flow; node: FlowNode }] => [
		`a new ${kind}`,
		flowOf(kind),
	]),
	[
		"a wait for a signal or a command",
		variant("wait", {
			until: {
				kind: "any",
				signal: { name: "ready" },
				command: { command: "true", everyMinutes: 5 },
			},
		}),
	],
	[
		"a wait on a command",
		variant("wait", {
			until: { kind: "command", command: "true", everyMinutes: 5 },
		}),
	],
	[
		"a value a person fills in",
		variant("value", {
			by: "person",
			prompt: "Which?",
			output: { type: "object" },
		}),
	],
	[
		"a value a model fills in",
		variant("value", { by: "model", prompt: "Which?" }),
	],
	[
		"a subflow for each item",
		variant("call", {
			each: {
				source: { kind: "json", value: "[]" },
				as: "item",
				branch: "per-item",
			},
		}),
	],
	[
		"a gate with a deadline",
		variant("gate", { deadline: { minutes: 60, choose: "yes" } }),
	],
];

describe("a part's editor", () => {
	for (const [name, { flow, node }] of CASES) {
		test(`opens for every part of ${name}`, () => {
			const keys = partKeys(flow, node);
			expect(keys.length).toBeGreaterThan(0);
			for (const key of keys.filter((each) => !fullTextOf(node, each))) {
				const view = render(
					<QueryClientProvider client={new QueryClient()}>
						<PartEditor
							partKey={key}
							title={key}
							ctx={{
								projectId: "p",
								flow,
								node,
								facts: undefined,
								runs: 0,
								profileName: () => undefined,
								edit: { node: () => {}, flow: () => {} },
							}}
						/>
					</QueryClientProvider>,
				);
				const text = view.container.textContent ?? "";
				expect([
					key,
					view.container.childElementCount > 0,
					text.includes("Nothing to set here."),
				]).toEqual([key, true, false]);
				view.unmount();
			}
		});
	}
});

describe("an outcome line", () => {
	const base = {
		...newFlow(),
		nodes: [
			flowOf("agent").node,
			{ ...flowOf("end").node, id: "a" },
			{ ...flowOf("end").node, id: "b" },
		],
		edges: [{ id: "agent-done-a", from: "agent", outcome: "done", to: "a" }],
	} as Flow;

	test("moves to the station you pick", () => {
		expect(
			goTo(base, "agent", "done", "b").edges.map((edge) => [
				edge.from,
				edge.outcome,
				edge.to,
			]),
		).toEqual([["agent", "done", "b"]]);
	});

	test("ends the run when you pick that", () => {
		expect(goTo(base, "agent", "done", "").edges).toEqual([]);
	});
});

describe("a code part", () => {
	test("opens tasks, commands, rules and lists in full screen", () => {
		const keyed: [NewNodeKind, string][] = [
			["agent", "prompt"],
			["command", "command"],
			["service", "start"],
			["decision", "prompt"],
			["branch", "rule"],
			["convert", "value"],
			["since-last-run", "items"],
		];
		for (const [kind, key] of keyed)
			expect([kind, fullTextOf(flowOf(kind).node, key) !== null]).toEqual([
				kind,
				true,
			]);
	});

	test("keeps a Gate's question in its popover, beside its title", () => {
		expect(fullTextOf(flowOf("gate").node, "prompt")).toBeNull();
	});

	test("writes the new text back to the node", () => {
		const { node } = flowOf("command");
		const full = fullTextOf(node, "command");
		const written = full?.write(node, "echo hi");
		expect(written?.type === "command" ? written.command : null).toBe(
			"echo hi",
		);
	});
});
