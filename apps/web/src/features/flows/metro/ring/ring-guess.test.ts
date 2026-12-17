import { describe, expect, test } from "bun:test";
import { type Flow, flowSchema, newFlow } from "@nightshift/flows";
import { guessNext } from "./ring-guess";

const at = { x: 0, y: 0 };

function flowOf(
	nodes: Record<string, unknown>[],
	edges: [string, string, string][],
	start = "a",
): Flow {
	return flowSchema.parse({
		...newFlow(),
		start,
		nodes: nodes.map((node) => ({ position: at, label: node.id, ...node })),
		edges: edges.map(([from, outcome, to], index) => ({
			id: `e${index}`,
			from,
			outcome,
			to,
		})),
	});
}

const command = (id: string) => ({ id, type: "command", command: "true" });
const end = (id: string) => ({ id, type: "end", status: "done" });
const gate = (id: string) => ({
	id,
	type: "decision",
	by: "person",
	prompt: "Go on?",
	options: [{ name: "yes" }, { name: "no" }],
});

const keys = (flow: Flow, from: string, outcome: string, others?: Flow[]) =>
	guessNext(flow, { from, outcome }, others).map((guess) => guess.key);

describe("the guess", () => {
	test("after a Gate's other arm, the guess is End", () => {
		const flow = flowOf([gate("a"), end("done")], [["a", "yes", "done"]]);
		expect(keys(flow, "a", "no")[0]).toBe("end");
	});

	test("a step that hands on a list gets a Gate first", () => {
		const flow = flowOf(
			[
				{
					...command("a"),
					output: { type: "array", items: { type: "string" } },
				},
				end("done"),
			],
			[["a", "fail", "done"]],
		);
		expect(keys(flow, "a", "pass")[0]).toBe("gate");
	});

	test("lines that split and do not meet again get a Join", () => {
		const flow = flowOf(
			[command("a"), command("b"), command("c"), end("done")],
			[
				["a", "pass", "b"],
				["a", "pass", "c"],
				["c", "pass", "done"],
			],
		);
		expect(keys(flow, "b", "pass")[0]).toBe("join");
	});

	test("what you placed after the same kind of step in other flows counts", () => {
		const flow = flowOf([command("a"), end("done")], [["a", "fail", "done"]]);
		const other = flowOf([command("x"), gate("y")], [["x", "pass", "y"]], "x");
		expect(keys(flow, "a", "pass", [other])).toEqual(["gate"]);
	});

	test("there are two guesses at most", () => {
		const flow = flowOf(
			[
				{
					...command("a"),
					output: { type: "array", items: { type: "string" } },
				},
			],
			[],
		);
		const other = flowOf(
			[command("x"), command("y")],
			[["x", "fail", "y"]],
			"x",
		);
		expect(keys(flow, "a", "fail", [other])).toEqual(["gate", "command"]);
	});

	test("with no clear guess, there is none", () => {
		const flow = flowOf([command("a"), end("b")], [["a", "pass", "b"]]);
		expect(keys(flow, "a", "pass")).toEqual([]);
	});
});
