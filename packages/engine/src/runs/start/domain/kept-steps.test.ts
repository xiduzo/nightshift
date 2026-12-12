import { describe, expect, test } from "bun:test";
import {
	type AgentNode,
	type DecisionNode,
	FLOW_VERSION,
	type Flow,
	type FlowEdge,
	type FlowNode,
	type JsonValue,
} from "@nightshift/flows";
import {
	type EarlierRun,
	type EarlierStep,
	KEEPS_A_VARIABLE,
	keptChain,
	NOT_THE_SAME_INPUTS,
	NOT_THE_SAME_START,
	NOT_THE_SAME_VARIABLES,
	NOTHING_LEFT,
	VARIABLE_READS_THE_RUN,
} from "./kept-steps";
import type { Works } from "./service-devices";
import { PIN_MAX_BYTES } from "./test-run";

const at = { x: 0, y: 0 };

const agent = (id: string, prompt = `Do ${id}`): AgentNode => ({
	id,
	type: "agent",
	position: at,
	prompt,
	harness: "claude-code",
	model: "sonnet",
	permissionMode: "acceptEdits",
	session: "fresh",
});

const gate = (id: string): DecisionNode => ({
	id,
	type: "decision",
	position: at,
	prompt: "Send it?",
	options: [{ name: "pass" }, { name: "hold" }],
	by: "person",
});

const edge = (from: string, to: string, outcome = "pass"): FlowEdge => ({
	id: `${from}-${outcome}-${to}`,
	from,
	outcome,
	to,
});

function flowOf(
	nodes: FlowNode[],
	edges: FlowEdge[],
	more: Partial<Flow> = {},
): Flow {
	return {
		version: FLOW_VERSION,
		inputs: [],
		outputs: [],
		start: nodes[0]?.id ?? "",
		nodes,
		edges,
		...more,
	};
}

const line = (nodes: FlowNode[], more: Partial<Flow> = {}): Flow =>
	flowOf(
		nodes,
		nodes.slice(1).map((node, i) => edge(nodes[i]?.id ?? "", node.id)),
		more,
	);

const works: Works = (node) =>
	node.type === "agent" || node.type === "command" ? "worktree" : null;

const TREE = "a".repeat(40);
const OTHER_TREE = "b".repeat(40);

function step(
	nodeId: string,
	order: number,
	fields: Partial<EarlierStep> = {},
): EarlierStep {
	return {
		id: `step-${nodeId}`,
		nodeId,
		top: true,
		startedAt: order * 100,
		endedAt: order * 100 + 50,
		outcome: "pass",
		outputs: { outcome: "pass", summary: `${nodeId} done`, visit: 1 },
		stoodIn: false,
		keptFrom: null,
		answers: [],
		answerFiles: false,
		copyStart: TREE,
		...fields,
	};
}

const failed = (nodeId: string, order: number): EarlierStep =>
	step(nodeId, order, { outcome: "error", outputs: { visit: 1 } });

function earlier(
	flow: Flow,
	steps: EarlierStep[],
	inputs: Record<string, JsonValue> = {},
): EarlierRun {
	return { id: "run-1", flow, inputs, steps };
}

const ids = (chain: { kept: { nodeId: string }[] }) =>
	chain.kept.map((kept) => kept.nodeId);

const six = ["one", "two", "three", "four", "five", "six"];

describe("the steps a run that starts again keeps", () => {
	test("a flow of 6 agent steps where step 5 failed and its node changed keeps 4 and runs 2", () => {
		const before = line(six.map((id) => agent(id)));
		const now = line(
			six.map((id) => agent(id, id === "five" ? "Do five better" : undefined)),
		);
		const run = earlier(before, [
			...six.slice(0, 4).map((id, i) => step(id, i)),
			failed("five", 4),
		]);

		const chain = keptChain(run, { flow: now, inputs: {} }, works);

		expect(ids(chain)).toEqual(["one", "two", "three", "four"]);
		expect(chain.resumesAt).toEqual(["five"]);
		expect(chain.why).toBe('"five" is not the same in the newest flow.');
		expect(chain.readsCopy).toBe(true);
		expect(chain.kept[0]?.output).toEqual({
			runId: "run-1",
			stepId: "step-one",
			endedAt: 50,
			outcome: "pass",
			outputs: { outcome: "pass", summary: "one done", visit: 1 },
		});
	});

	test("the same flow keeps the steps that finished and runs the one that failed", () => {
		const flow = line(six.map((id) => agent(id)));
		const run = earlier(flow, [
			step("one", 0),
			step("two", 1),
			failed("three", 2),
		]);

		const chain = keptChain(run, { flow, inputs: {} }, works);

		expect(ids(chain)).toEqual(["one", "two"]);
		expect(chain.resumesAt).toEqual(["three"]);
		expect(chain.why).toBe('"three" did not finish in that run.');
	});

	test("a finished step after a changed node runs again", () => {
		const before = line(six.map((id) => agent(id)));
		const now = line(
			six.map((id) => agent(id, id === "two" ? "Another prompt" : undefined)),
		);
		const run = earlier(before, [
			step("one", 0),
			step("two", 1),
			step("three", 2),
			failed("four", 3),
		]);

		const chain = keptChain(run, { flow: now, inputs: {} }, works);

		expect(ids(chain)).toEqual(["one"]);
		expect(chain.resumesAt).toEqual(["two"]);
	});

	test("a node that only moved on the canvas keeps its step", () => {
		const before = line([agent("one"), agent("two")]);
		const now = line([
			{ ...agent("one"), position: { x: 400, y: 80 } },
			agent("two", "Changed"),
		]);
		const run = earlier(before, [step("one", 0), failed("two", 1)]);

		expect(ids(keptChain(run, { flow: now, inputs: {} }, works))).toEqual([
			"one",
		]);
	});

	test("other inputs, other variables or another first node keep nothing", () => {
		const flow = line([agent("one"), agent("two")]);
		const run = earlier(flow, [step("one", 0), failed("two", 1)], {
			topic: "bikes",
		});
		const nothing = (now: Flow, inputs: Record<string, JsonValue>) => {
			const chain = keptChain(run, { flow: now, inputs }, works);
			return [ids(chain), chain.resumesAt, chain.why];
		};

		expect(nothing(flow, { topic: "bikes", depth: "3" })).toEqual([
			[],
			["one"],
			NOT_THE_SAME_INPUTS,
		]);
		expect(
			nothing(
				{ ...flow, variables: [{ name: "count", type: "number" }] },
				{ topic: "bikes" },
			),
		).toEqual([[], ["one"], NOT_THE_SAME_VARIABLES]);
		expect(nothing({ ...flow, start: "two" }, { topic: "bikes" })).toEqual([
			[],
			["two"],
			NOT_THE_SAME_START,
		]);
		expect(
			ids(keptChain(run, { flow, inputs: { topic: "bikes" } }, works)),
		).toEqual(["one"]);
	});

	test("a flow with a variable that it keeps between runs, or one that starts from a value of the run, keeps nothing", () => {
		const keeps = line([agent("one"), agent("two")], {
			variables: [{ name: "seen", type: "text", keep: "project" }],
		});
		const reads = line([agent("one"), agent("two")], {
			variables: [{ name: "where", type: "text", initial: "{{run.branch}}" }],
		});
		const steps = [step("one", 0), failed("two", 1)];

		expect(
			keptChain(earlier(keeps, steps), { flow: keeps, inputs: {} }, works).why,
		).toBe(KEEPS_A_VARIABLE);
		expect(
			keptChain(earlier(reads, steps), { flow: reads, inputs: {} }, works).why,
		).toBe(VARIABLE_READS_THE_RUN);
	});

	test("a node that reads the branch of the run runs again, one that reads the name of the flow is kept", () => {
		const flow = line([
			agent("one", "Work on {{run.flow}}"),
			agent("two", "Push {{run.branch}}"),
			agent("three"),
		]);
		const run = earlier(flow, [
			step("one", 0),
			step("two", 1),
			failed("three", 2),
		]);

		const chain = keptChain(run, { flow, inputs: {} }, works);

		expect(ids(chain)).toEqual(["one"]);
		expect(chain.resumesAt).toEqual(["two"]);
	});
});

describe("a Gate of the run before", () => {
	const flow = line([gate("approve"), agent("send"), agent("report")]);
	const after = [step("send", 1), failed("report", 2)];

	test("keeps the answer that a person gave", () => {
		const run = earlier(flow, [
			step("approve", 0, { answers: [{ byPerson: true }], copyStart: null }),
			...after,
		]);

		expect(ids(keptChain(run, { flow, inputs: {} }, works))).toEqual([
			"approve",
			"send",
		]);
	});

	test("asks again when its deadline answered, and when a file came with the answer", () => {
		const byDeadline = earlier(flow, [
			step("approve", 0, { answers: [{ byPerson: false }], copyStart: null }),
			...after,
		]);
		const withFile = earlier(flow, [
			step("approve", 0, {
				answers: [{ byPerson: true }],
				answerFiles: true,
				copyStart: null,
			}),
			...after,
		]);

		const asked = keptChain(byDeadline, { flow, inputs: {} }, works);
		expect([ids(asked), asked.resumesAt]).toEqual([[], ["approve"]]);
		expect(asked.why).toBe('Nobody answered "approve", so it asks again.');
		expect(ids(keptChain(withFile, { flow, inputs: {} }, works))).toEqual([]);
	});

	test("asks again when its question changed", () => {
		const now = line([
			{ ...gate("approve"), prompt: "Send it to all?" },
			agent("send"),
			agent("report"),
		]);
		const run = earlier(flow, [
			step("approve", 0, { answers: [{ byPerson: true }], copyStart: null }),
			...after,
		]);

		expect(ids(keptChain(run, { flow: now, inputs: {} }, works))).toEqual([]);
	});
});

describe("the project copy of the run before", () => {
	const flow = line([agent("plan"), agent("build"), agent("review")]);

	test("a step that changed files runs again, with the steps after it", () => {
		const run = earlier(flow, [
			step("plan", 0),
			step("build", 1),
			step("review", 2, { outcome: "error", copyStart: OTHER_TREE }),
		]);

		const chain = keptChain(run, { flow, inputs: {} }, works);

		expect(ids(chain)).toEqual(["plan"]);
		expect(chain.resumesAt).toEqual(["build"]);
		expect(chain.why).toBe(
			'"build" changed files of the project, so it does its work again.',
		);
	});

	test("a step with no later record of the copy runs again", () => {
		const stopped = earlier(flow, [step("plan", 0), step("build", 1)]);
		const noRecord = earlier(flow, [
			step("plan", 0, { copyStart: null }),
			failed("build", 1),
		]);

		const afterStop = keptChain(stopped, { flow, inputs: {} }, works);
		expect(ids(afterStop)).toEqual(["plan"]);
		expect(afterStop.why).toBe(
			'Night Shift has no record of the files that "build" left, so it does its work again.',
		);
		expect(ids(keptChain(noRecord, { flow, inputs: {} }, works))).toEqual([]);
	});

	test("a step that does not work in the copy needs no record, and the chain then reads no copy", () => {
		const web: FlowNode = {
			id: "fetch",
			type: "web-request",
			position: at,
			method: "GET",
			url: "https://example.com/items",
		};
		const fetchThenPlan = line([web, agent("plan")]);
		const run = earlier(fetchThenPlan, [
			step("fetch", 0, { copyStart: null }),
			step("plan", 1, { outcome: "error" }),
		]);

		const chain = keptChain(run, { flow: fetchThenPlan, inputs: {} }, works);

		expect(ids(chain)).toEqual(["fetch"]);
		expect(chain.readsCopy).toBe(false);
	});

	test("a step that stood in in the run before did no work in the copy, and keeps the step it first came from", () => {
		const from = { runId: "run-0", stepId: "step-first", endedAt: 7 };
		const run = earlier(flow, [
			step("plan", 0, { stoodIn: true, keptFrom: from, copyStart: null }),
			step("build", 1),
			failed("review", 2),
		]);

		const chain = keptChain(run, { flow, inputs: {} }, works);

		expect(ids(chain)).toEqual(["plan", "build"]);
		expect(chain.kept[0]?.output).toMatchObject(from);
		expect(chain.kept[1]?.output).toMatchObject({
			runId: "run-1",
			stepId: "step-build",
		});
	});
});

describe("the shape of the flow", () => {
	test("a node that ran more than one time ends the chain", () => {
		const flow = flowOf(
			[agent("draft"), agent("check"), agent("publish")],
			[
				edge("draft", "check"),
				{ ...edge("check", "draft", "again"), max: 3 },
				edge("check", "publish"),
			],
		);
		const run = earlier(flow, [
			step("draft", 0),
			step("check", 1, { outcome: "again" }),
			{ ...step("draft", 2), id: "step-draft-2" },
			{ ...step("check", 3), id: "step-check-2" },
			failed("publish", 4),
		]);

		const chain = keptChain(run, { flow, inputs: {} }, works);

		expect(ids(chain)).toEqual([]);
		expect(chain.why).toBe('"draft" ran more than one time.');
	});

	test("a node that fans out is kept, and each branch runs", () => {
		const flow = flowOf(
			[agent("plan"), agent("left"), agent("right")],
			[edge("plan", "left"), edge("plan", "right")],
		);
		const run = earlier(flow, [
			step("plan", 0),
			step("left", 1),
			failed("right", 1),
		]);

		const chain = keptChain(run, { flow, inputs: {} }, works);

		expect(ids(chain)).toEqual(["plan"]);
		expect(chain.resumesAt).toEqual(["left", "right"]);
		expect(chain.why).toBe('The flow splits after "plan".');
	});

	test("a Subflow, an End, a Join and a Lease run", () => {
		const stops: FlowNode[] = [
			{ id: "inner", type: "call", position: at, flow: "other", inputs: {} },
			{ id: "stop", type: "end", position: at, status: "done" },
			{ id: "meet", type: "join", position: at, wait: "all" },
			{ id: "lock", type: "lease", position: at, name: "deploy" },
		];
		for (const node of stops) {
			const flow = line([agent("one"), node, agent("three")]);
			const run = earlier(flow, [
				step("one", 0),
				step(node.id, 1, { outcome: "done" }),
				failed("three", 2),
			]);

			const chain = keptChain(run, { flow, inputs: {} }, works);

			expect([node.type, ids(chain), chain.resumesAt]).toEqual([
				node.type,
				["one"],
				[node.id],
			]);
		}
	});

	test("an edge that changed after a kept step sends the new run the new way", () => {
		const before = line([agent("one"), agent("two"), agent("three")]);
		const now = flowOf(
			[agent("one"), agent("two"), agent("three")],
			[edge("one", "three"), edge("two", "three")],
		);
		const run = earlier(before, [step("one", 0), failed("two", 1)]);

		const chain = keptChain(run, { flow: now, inputs: {} }, works);

		expect(ids(chain)).toEqual(["one"]);
		expect(chain.resumesAt).toEqual(["three"]);
		expect(chain.why).toBe('The flow goes another way after "one" now.');
	});

	test("a run whose every step finished has nothing left to run", () => {
		const fetch: FlowNode = {
			id: "two",
			type: "web-request",
			position: at,
			method: "GET",
			url: "https://example.com",
		};
		const ends = line([agent("one"), fetch]);
		const all = keptChain(
			earlier(ends, [
				step("one", 0),
				step("two", 1, { copyStart: null }),
				{ ...step("inner", 2), top: false },
			]),
			{ flow: ends, inputs: {} },
			works,
		);
		expect(ids(all)).toEqual(["one", "two"]);
		expect([all.resumesAt, all.why]).toEqual([[], NOTHING_LEFT]);
	});

	test("an output that is too large to keep runs again", () => {
		const flow = line([agent("one"), agent("two")]);
		const run = earlier(flow, [
			step("one", 0, {
				outputs: { outcome: "pass", output: "x".repeat(PIN_MAX_BYTES) },
			}),
			failed("two", 1),
		]);

		const chain = keptChain(run, { flow, inputs: {} }, works);

		expect(ids(chain)).toEqual([]);
		expect(chain.why).toBe('The output of "one" is too large to keep.');
	});
});
