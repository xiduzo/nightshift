import { describe, expect, test } from "bun:test";
import type { Flow, FlowNode } from "@nightshift/flows";
import type { Part, SentenceContext } from "./sentence-model";
import { sentenceOf } from "./sentence-of";

const review = {
	id: "review",
	type: "agent",
	position: { x: 0, y: 0 },
	prompt: "Check one Renovate PR\nThen answer.",
	session: "fresh",
	profile: { device: "d1", profile: "p1" },
	outcomes: [{ name: "safe" }, { name: "risky" }],
} as unknown as FlowNode;

const list = {
	id: "list",
	type: "command",
	position: { x: 0, y: 0 },
	command: "# list them\nset -e\ngh pr list --label renovate",
	stdout: "json",
	exits: [
		{ name: "found", code: "data" },
		{ name: "none", code: "data" },
		{ name: "fail" },
	],
	timeoutMinutes: 10,
} as unknown as FlowNode;

const flow = {
	nodes: [list, review],
	edges: [],
	inputs: [],
} as unknown as Flow;

function contextWith(look: string[] = []): SentenceContext {
	return {
		flow,
		facts: undefined,
		profileName: () => ({ name: "sonnet", where: "this computer" }),
		look: new Set(look),
	};
}

function partsOf(node: FlowNode, ctx: SentenceContext): Part[] {
	return sentenceOf(node, ctx)
		.flat()
		.filter((word): word is Part => typeof word !== "string");
}

function text(node: FlowNode, ctx: SentenceContext): string {
	return sentenceOf(node, ctx)
		.map((line) =>
			line
				.map((word) => (typeof word === "string" ? word : `[${word.text}]`))
				.join(" "),
		)
		.join("\n");
}

describe("the sentence of a node", () => {
	test("an agent names who works where, the task and its answers", () => {
		expect(text(review, contextWith()).split("\n")[0]).toBe(
			"[sonnet] on [this computer] does [Check one Renovate PR] and answers with [safe · risky]",
		);
	});

	test("a part the person did not set reads as a default", () => {
		const timeout = partsOf(review, contextWith()).find(
			(part) => part.key === "timeout",
		);
		expect(timeout).toMatchObject({ text: "no time limit", origin: "default" });
	});

	test("a missing time limit that the runs flag is worth a look", () => {
		const timeout = partsOf(review, contextWith(["no-limit:review"])).find(
			(part) => part.key === "timeout",
		);
		expect(timeout?.origin).toBe("look");
	});

	test("a command shows its first real line and the outcomes its output picks", () => {
		expect(text(list, contextWith())).toBe(
			[
				"Run [gh pr list --label renovate] with [no secrets] . It prints [JSON] as [free text]",
				"Its output picks [found · none] , other codes are [fail]",
				"It stops after [10m]",
			].join("\n"),
		);
	});
});
