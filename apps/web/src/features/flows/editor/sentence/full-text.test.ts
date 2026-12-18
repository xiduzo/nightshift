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
