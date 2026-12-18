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

describe("a part's editor", () => {
	for (const kind of KINDS) {
		test(`opens for every part of a new ${kind}`, () => {
			const { flow, node } = flowOf(kind);
			const keys = partKeys(flow, node);
			expect(keys.length).toBeGreaterThan(0);
			for (const key of keys) {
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
				expect([key, view.container.childElementCount > 0]).toEqual([
					key,
					true,
				]);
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
