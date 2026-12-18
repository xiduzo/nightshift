import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { FLOW_VERSION, type Flow, flowSchema } from "../flow";
import { canMakeSection, sectionOf } from "./shape";

const factory = flowSchema.parse(
	JSON.parse(
		readFileSync(
			join(import.meta.dir, "fixtures", "feature-factory.json"),
			"utf8",
		),
	),
);

const command = (id: string) => ({
	id,
	type: "command" as const,
	position: { x: 0, y: 0 },
	command: "true",
});
const edge = (from: string, outcome: string, to: string) => ({
	id: `${from}-${outcome}-${to}`,
	from,
	outcome,
	to,
});

const small: Flow = flowSchema.parse({
	version: FLOW_VERSION,
	start: "a",
	nodes: ["a", "b", "c", "d", "e", "f"].map(command),
	edges: [
		edge("a", "pass", "b"),
		edge("b", "pass", "c"),
		edge("b", "fail", "e"),
		edge("c", "pass", "d"),
		{ ...edge("d", "fail", "c"), max: 2 },
	],
});

describe("canMakeSection", () => {
	test("a connected part with one entry can be a Section", () => {
		expect(canMakeSection(small, ["b", "c", "d"])).toEqual({
			ok: true,
			entry: "b",
		});
	});

	test("the start is an entry", () => {
		expect(canMakeSection(small, ["a", "b"])).toEqual({ ok: true, entry: "a" });
	});

	test("a loop inside the Section keeps one entry", () => {
		expect(canMakeSection(small, ["b", "c", "d", "e"])).toEqual({
			ok: true,
			entry: "b",
		});
	});

	test("no nodes", () => {
		expect(canMakeSection(small, [])).toEqual({
			ok: false,
			problems: [{ code: "empty" }],
		});
	});

	test("unknown ids are reported and left out of the other checks", () => {
		expect(canMakeSection(small, ["b", "zz"])).toEqual({
			ok: false,
			problems: [{ code: "unknown-nodes", nodes: ["zz"] }],
		});
		expect(canMakeSection(small, ["zz"])).toEqual({
			ok: false,
			problems: [{ code: "unknown-nodes", nodes: ["zz"] }, { code: "empty" }],
		});
	});

	test("nodes that fall apart are not one part", () => {
		expect(canMakeSection(small, ["a", "b", "f"])).toEqual({
			ok: false,
			problems: [{ code: "not-connected", parts: [["a", "b"], ["f"]] }],
		});
	});

	test("a part no edge leads into has no entry", () => {
		expect(canMakeSection(small, ["f"])).toEqual({
			ok: false,
			problems: [{ code: "no-entry" }],
		});
	});

	test("the flow entering at two nodes is two entries", () => {
		expect(canMakeSection(small, ["c", "d"])).toEqual({ ok: true, entry: "c" });
		expect(canMakeSection(small, ["d", "e"])).toEqual({
			ok: false,
			problems: [
				{ code: "not-connected", parts: [["d"], ["e"]] },
				{ code: "several-entries", entries: ["d", "e"] },
			],
		});
	});

	test("nodes another Section holds are taken, except by that Section itself", () => {
		const flow: Flow = {
			...small,
			sections: [{ id: "mid", label: "Middle", nodes: ["c", "d"] }],
		};
		expect(canMakeSection(flow, ["b", "c", "d"])).toEqual({
			ok: false,
			problems: [
				{
					code: "in-other-section",
					nodes: [
						{ node: "c", section: "mid" },
						{ node: "d", section: "mid" },
					],
				},
			],
		});
		expect(canMakeSection(flow, ["b", "c", "d"], { section: "mid" })).toEqual({
			ok: true,
			entry: "b",
		});
	});

	test("feature-factory: the Sections of the research sketch", () => {
		expect(canMakeSection(factory, ["branch", "rest", "design"])).toEqual({
			ok: true,
			entry: "branch",
		});
		expect(canMakeSection(factory, ["spec", "clarify", "validate"])).toEqual({
			ok: true,
			entry: "spec",
		});
		expect(canMakeSection(factory, ["build", "stack", "scope"])).toEqual({
			ok: true,
			entry: "build",
		});
		expect(
			canMakeSection(factory, [
				"ux",
				"ui_design",
				"security",
				"code",
				"verdict",
			]),
		).toEqual({
			ok: false,
			problems: [{ code: "several-entries", entries: ["ux", "security"] }],
		});
	});
});

describe("sectionOf", () => {
	test("the Section that holds a node", () => {
		const flow: Flow = {
			...small,
			sections: [{ id: "mid", label: "Middle", nodes: ["c", "d"] }],
		};
		expect(sectionOf(flow, "d")?.id).toBe("mid");
		expect(sectionOf(flow, "a")).toBeUndefined();
		expect(sectionOf(small, "a")).toBeUndefined();
	});
});
