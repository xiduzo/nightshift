import { describe, expect, test } from "bun:test";
import { FLOW_VERSION, flowSchema } from "../../flow";
import { validateFlow } from "../../validate";
import type { DecisionNode } from "./decision";

function gate(extra: Partial<DecisionNode> = {}): DecisionNode {
	return {
		id: "ship",
		type: "decision",
		position: { x: 0, y: 0 },
		prompt: "Ship it?",
		options: [{ name: "approve" }, { name: "reject" }],
		by: "person",
		...extra,
	};
}

function parse(node: Record<string, unknown>) {
	return flowSchema.parse({
		version: FLOW_VERSION,
		start: "ship",
		nodes: [node],
		edges: [],
	}).nodes[0] as DecisionNode;
}

describe("lockScreen", () => {
	test("is optional: a Gate without it reads as not answered from the lock screen", () => {
		const { lockScreen: _, ...node } = gate();
		expect(parse(node).lockScreen).toBeUndefined();
	});

	test("a flow file of today's version keeps it", () => {
		expect(parse(gate({ lockScreen: true })).lockScreen).toBe(true);
	});

	test("must be a boolean", () => {
		expect(() => parse({ ...gate(), lockScreen: "yes" })).toThrow();
	});
});

describe("deadline", () => {
	const flow = (node: DecisionNode) =>
		flowSchema.parse({
			version: FLOW_VERSION,
			inputs: [{ name: "at", type: "text" }],
			start: node.id,
			nodes: [node],
			edges: [],
		});
	const errors = (node: DecisionNode) =>
		validateFlow(flow(node))
			.filter((issue) => issue.severity === "error")
			.map((issue) => issue.message);

	test("is optional, and a flow file of today's version keeps it", () => {
		expect(parse(gate()).deadline).toBeUndefined();
		expect(
			parse(gate({ deadline: { at: "07:00", choose: "reject" } })).deadline,
		).toEqual({ at: "07:00", choose: "reject" });
	});

	test("a Gate with a time or a number of minutes and one of its options is valid", () => {
		expect(
			errors(gate({ deadline: { at: "{{at}}", choose: "reject" } })),
		).toEqual([]);
		expect(
			errors(gate({ deadline: { minutes: 90, choose: "approve" } })),
		).toEqual([]);
	});

	test("chooses one of the Gate's options", () => {
		expect(errors(gate({ deadline: { at: "07:00", choose: "keep" } }))).toEqual(
			[
				'The deadline of Gate "ship" chooses "keep", which is not one of its options. Choose one of: approve, reject.',
			],
		);
	});

	test("has exactly one of a time and a number of minutes", () => {
		const one =
			'The deadline of Gate "ship" needs a time or a number of minutes. Give it one of the two.';
		expect(errors(gate({ deadline: { choose: "reject" } }))).toEqual([one]);
		expect(
			errors(gate({ deadline: { at: "07:00", minutes: 5, choose: "reject" } })),
		).toEqual([one]);
	});

	test("reads known names", () => {
		expect(
			errors(gate({ deadline: { at: "{{ghost}}", choose: "reject" } })),
		).toEqual([
			expect.stringContaining('The deadline of "ship" uses {{ghost}}'),
		]);
	});

	test("belongs to a Gate only", () => {
		expect(
			errors(gate({ by: "model", deadline: { minutes: 5, choose: "reject" } })),
		).toEqual([
			'Decision node "ship" has a deadline, but a model decides it. Only a Gate waits for an answer. Remove the deadline, or let a person decide.',
		]);
	});
});

describe("title", () => {
	const flow = (node: DecisionNode) =>
		flowSchema.safeParse({
			version: FLOW_VERSION,
			start: node.id,
			nodes: [node],
			edges: [],
		});
	const errors = (node: DecisionNode) => {
		const parsed = flow(node);
		if (!parsed.success) throw parsed.error;
		return validateFlow(parsed.data)
			.filter((issue) => issue.severity === "error")
			.map((issue) => issue.message);
	};

	test("is optional, and a flow file of today's version keeps it", () => {
		expect(parse(gate()).title).toBeUndefined();
		expect(parse(gate({ title: "Merge the green ones?" })).title).toBe(
			"Merge the green ones?",
		);
	});

	test("is one line of at most 80 characters", () => {
		expect(flow(gate({ title: "x".repeat(80) })).success).toBe(true);
		expect(flow(gate({ title: "x".repeat(81) })).success).toBe(false);
		expect(flow(gate({ title: "Merge?\nAll of them" })).success).toBe(false);
		expect(flow(gate({ title: "  " })).success).toBe(false);
	});

	test("belongs to a person: a rule or a model has none", () => {
		expect(errors(gate({ title: "Merge?" }))).toEqual([]);
		expect(
			errors(
				gate({
					by: "rule",
					title: "Merge?",
					options: [{ name: "approve", when: "true" }, { name: "reject" }],
				}),
			),
		).toEqual([expect.stringContaining("has a title")]);
	});
});
