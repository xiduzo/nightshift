import { describe, expect, mock, test } from "bun:test";
import type { FlowNode } from "@nightshift/flows";

mock.module("@/env", () => ({
	ENV: { NODE_ENV: "test", VITE_SERVER_URL: "http://127.0.0.1:9" },
}));

const { fullTextOf } = await import("./full-text");

const outputTextOf = (node: FlowNode) => fullTextOf(node, "output");

const slide = {
	id: "slide",
	type: "agent",
	position: { x: 0, y: 0 },
	prompt: "Write the slide.",
	session: "fresh",
	outcomes: [{ name: "written" }],
	output: { type: "object", properties: { title: { type: "string" } } },
	outputInferred: true,
} as unknown as FlowNode;

describe("the output shape in full screen", () => {
	test("shows the output shape as JSON", () => {
		expect(JSON.parse(outputTextOf(slide)?.text ?? "")).toEqual({
			type: "object",
			properties: { title: { type: "string" } },
		});
	});

	test("writes valid JSON as a confirmed shape", () => {
		const full = outputTextOf(slide);
		const next = full?.write(slide, '{"type": "object"}');
		expect(next).toMatchObject({ output: { type: "object" } });
		expect(next).not.toHaveProperty("outputInferred");
	});

	test("keeps the node and names the problem while the JSON is not valid", () => {
		const full = outputTextOf(slide);
		expect(full?.write(slide, '{"type": ')).toBe(slide);
		expect(full?.problem?.('{"type": ')).toContain("not valid JSON");
		expect(full?.problem?.('{"type": "object"}')).toBeNull();
	});

	test("compares a typed shape with the saved one", () => {
		expect(outputTextOf(slide)?.saved?.('{"type":"object"}')).toBe(
			'{\n  "type": "object"\n}',
		);
	});

	test("has no output text for a node without an output shape", () => {
		const gate = {
			id: "gate",
			type: "decision",
			by: "person",
			position: { x: 0, y: 0 },
		} as unknown as FlowNode;
		expect(outputTextOf(gate)).toBeNull();
	});
});

const branch = {
	id: "branch",
	type: "decision",
	by: "rule",
	position: { x: 0, y: 0 },
	options: [
		{ name: "changes", when: "$count(vars.findings) > 0" },
		{ name: "pass" },
	],
} as unknown as FlowNode;

describe("a rule in full screen", () => {
	test("shows the rule of the first option as JSONata", () => {
		const full = fullTextOf(branch, "rule");
		expect(full?.text).toBe("$count(vars.findings) > 0");
		expect(full?.language).toBe("jsonata");
	});

	test("writes a valid rule to the first option only", () => {
		const next = fullTextOf(branch, "rule")?.write(branch, "vars.ok");
		expect(next).toMatchObject({
			options: [{ name: "changes", when: "vars.ok" }, { name: "pass" }],
		});
	});

	test("an empty rule clears the condition", () => {
		const next = fullTextOf(branch, "rule")?.write(branch, "");
		expect(next).toMatchObject({
			options: [{ name: "changes" }, { name: "pass" }],
		});
		expect(next?.type === "decision" && next.options[0]).not.toHaveProperty(
			"when",
		);
	});

	test("names the problem while the rule is not valid", () => {
		const full = fullTextOf(branch, "rule");
		expect(full?.problem?.("$count(")).not.toBeNull();
		expect(full?.problem?.("$count(vars.x)")).toBeNull();
		expect(full?.problem?.("")).toBeNull();
	});
});

describe("a default value in full screen", () => {
	const ask = {
		id: "ask",
		type: "value",
		by: "person",
		position: { x: 0, y: 0 },
		default: "skip",
	} as unknown as FlowNode;

	test("writes valid JSON and clears on empty", () => {
		const full = fullTextOf(ask, "default");
		expect(full?.text).toBe('"skip"');
		expect(full?.write(ask, "[1]")).toMatchObject({ default: [1] });
		expect(full?.write(ask, "")).not.toHaveProperty("default");
		expect(full?.problem?.("[1")).toContain("not valid JSON");
	});
});
