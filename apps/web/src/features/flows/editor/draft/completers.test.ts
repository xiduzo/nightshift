import { describe, expect, test } from "bun:test";
import { openRule, ruleCompleter, ruleGroups } from "./completers";
import type { VariableGroup } from "./flow-draft";

const groups: VariableGroup[] = [
	{
		scope: "inputs",
		variables: [{ text: "{{inputs.topic}}", label: "topic", json: false }],
	},
	{
		scope: "vars",
		variables: [{ text: "{{vars.findings}}", label: "findings", json: true }],
	},
	{
		scope: "security-check",
		variables: [{ text: "{{security-check.data}}", label: "data", json: true }],
	},
];

const rule = ruleCompleter(groups);

describe("JSONata rules complete", () => {
	test("the name typed before the cursor opens the list", () => {
		expect(openRule("$count(vars.fi", 14)).toEqual({
			start: 7,
			query: "vars.fi",
		});
		expect(openRule("$co", 3)).toEqual({ start: 0, query: "$co" });
		expect(openRule("x > 1", 5)).toBeNull();
		expect(openRule('name = "va', 10)).toBeNull();
	});

	test("data reads as the rule sees it", () => {
		expect(
			ruleGroups(groups).flatMap((group) =>
				group.variables.map((variable) => variable.text),
			),
		).toEqual(["topic", "vars.findings", "`security-check`.data"]);
	});

	test("a function and the data both match what you typed", () => {
		const texts = rule
			.match("co")
			.flatMap((group) => group.variables.map((variable) => variable.text));
		expect(texts).toContain("$count()");
		expect(texts).not.toContain("vars.findings");
		expect(
			rule
				.match("vars.fi")
				.flatMap((group) => group.variables.map((variable) => variable.text)),
		).toEqual(["vars.findings"]);
	});

	test("a name typed in full opens nothing", () => {
		expect(rule.match("vars.findings")).toEqual([]);
	});

	test("a function puts the cursor between its brackets", () => {
		const text = "$co > 0";
		const open = openRule(text, 3);
		if (!open) throw new Error("expected an open rule");
		const pick = { text: "$count()", label: "$count", json: false };
		expect(rule.complete(text, 3, open, pick)).toEqual({
			text: "$count() > 0",
			cursor: 7,
		});
	});

	test("a function before a bracket that is there keeps one bracket", () => {
		const text = "$co(vars.findings)";
		const open = openRule(text, 3);
		if (!open) throw new Error("expected an open rule");
		const pick = { text: "$count()", label: "$count", json: false };
		expect(rule.complete(text, 3, open, pick)).toEqual({
			text: "$count(vars.findings)",
			cursor: 7,
		});
	});

	test("a path takes the place of the whole name under the cursor", () => {
		const text = "$count(vars.fin) > 0";
		const open = openRule(text, 13);
		if (!open) throw new Error("expected an open rule");
		const pick = { text: "vars.findings", label: "findings", json: true };
		expect(rule.complete(text, 13, open, pick)).toEqual({
			text: "$count(vars.findings) > 0",
			cursor: 20,
		});
	});
});
