import { describe, expect, test } from "bun:test";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
	FLOW_VERSION,
	type Flow,
	type FlowNodeType,
	flowSchema,
	outputFieldsByType,
} from "../flow";
import { kitList } from "../kits";
import { NODE_FAMILY_LABEL, reservedOutcomes } from "../nodes";
import { validateFlow } from "../validate";
import { findEachExample, fixLoopExample, flowAuthoringGuide } from "./guide";

const guide = flowAuthoringGuide();

const summarizeSource: Flow = flowSchema.parse({
	version: FLOW_VERSION,
	inputs: [{ name: "item", type: "json", required: true }],
	start: "work",
	nodes: [
		{
			id: "work",
			type: "agent",
			position: { x: 0, y: 0 },
			profile: {
				device: "8c1e4f2a-6b0d-4a7e-9f3c-2d5b7e9a1c4f",
				profile: "worker",
			},
			prompt: "Summarize {{item.title}}: {{item.url}}",
		},
	],
	edges: [],
});

describe("the examples of the guide", () => {
	test("the fix loop is valid", () => {
		const issues = validateFlow(flowSchema.parse(fixLoopExample));
		expect(issues.filter((i) => i.severity === "error")).toEqual([]);
		expect(issues.map((i) => i.nodeId)).toEqual(["approve"]);
	});

	test("find and summarize each source is valid, with its called flow", () => {
		const flow = flowSchema.parse(findEachExample);
		const issues = validateFlow(flow, {
			flows: { "summarize-source": summarizeSource },
			name: "find-and-summarize",
		});
		expect(issues.filter((i) => i.severity === "error")).toEqual([]);
		expect(issues.map((i) => i.nodeId)).toEqual(["find", "all_read"]);
	});

	test("the guide shows the examples as they are", () => {
		expect(guide).toContain(JSON.stringify(fixLoopExample, null, 1));
		expect(guide).toContain(JSON.stringify(findEachExample, null, 1));
	});
});

describe("flowAuthoringGuide", () => {
	test("covers every node type with its output fields", () => {
		for (const type of Object.keys(outputFieldsByType) as FlowNodeType[]) {
			expect(guide).toContain(`### ${type}\n`);
			for (const field of outputFieldsByType[type]) {
				expect(guide).toContain(`\`${field}\``);
			}
		}
	});

	test("lists every kit under the heading of its family", () => {
		const kits = guide.slice(
			guide.indexOf("## Kits\n"),
			guide.indexOf("## Profiles\n"),
		);
		for (const kit of kitList()) {
			const heading = kits.indexOf(`\n${NODE_FAMILY_LABEL[kit.family]}:\n`);
			const line = kits.indexOf(`- \`${kit.name}\` (`);
			expect(heading, kit.name).toBeGreaterThan(0);
			expect(line, kit.name).toBeGreaterThan(heading);
			const between = kits.slice(heading + 1, line);
			expect(between.match(/\n[A-Z][a-z]+:\n/g), kit.name).toBeNull();
		}
	});

	test("names the reserved outcomes and the template forms", () => {
		for (const outcome of reservedOutcomes) expect(guide).toContain(outcome);
		for (const form of ["{{task}}", "{{vars.", "{{run.", "{{check.log_tail}}"])
			expect(guide).toContain(form);
	});

	test("stays short enough for every prompt", () => {
		const words = guide.split(/\s+/).filter(Boolean).length;
		expect(words).toBeLessThan(5155);
	});
});

describe("the nightshift-flows skill", () => {
	const path = join(
		import.meta.dir,
		"..",
		"..",
		"..",
		"..",
		"skills",
		"nightshift-flows",
		"SKILL.md",
	);
	const marker =
		"<!-- Generated from flowAuthoringGuide() in packages/flows. Do not edit below this line. -->";

	test("holds the guide as it is", () => {
		const text = readFileSync(path, "utf8");
		const at = text.indexOf(marker);
		expect(at).toBeGreaterThan(0);
		const head = text.slice(0, at + marker.length);
		const want = `${head}\n\n${guide}`;
		if (process.env.UPDATE_SKILL === "1" && text !== want)
			writeFileSync(path, want);
		else expect(text).toBe(want);
	});
});
