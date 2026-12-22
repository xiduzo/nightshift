import { describe, expect, test } from "bun:test";
import type { StepReportSpec } from "../port/types";
import {
	DEFAULT_RULES,
	REPORT_TOOL_NAME,
	type ReportRules,
	reportRules,
	type StepReport,
} from "./step-report";
import {
	INVALID_DATA_TEXT,
	isRefusedReport,
	parseStepReport,
	parseTextReport,
} from "./step-report-parse";
import {
	stepReportSetup,
	textReportInstruction,
	toolReportInstruction,
} from "./step-report-prompt";
import {
	REPORT_ACK,
	reportInputSchema,
	reportStepTool,
} from "./step-report-tool";

const TOOL_REPORT_INSTRUCTION =
	'When you are done, call the `report_step` tool exactly once, as your last action. Night Shift reads this report to pick the next step. Use outcome "pass" when the task is done, "fail" when it is not, and "needs-input" when you need a person to decide or provide something. Put a one or two sentence summary of the result in `summary`: later steps and the person read it, often without the rest of your work.';

const TEXT_REPORT_INSTRUCTION = [
	"Night Shift reads a report from you to pick the next step. When you are done, end your final message with exactly one line in this format:",
	'NIGHTSHIFT-REPORT: {"outcome": "pass", "summary": "One or two sentences about the result."}',
	'Use outcome "pass" when the task is done, "fail" when it is not, and "needs-input" when you need a person to decide or provide something.',
].join("\n");

const REPORT_TOOL_ID = "mcp__tanstack__report_step";

describe("stepReportSetup", () => {
	test("changes nothing without stepReport", () => {
		expect(
			stepReportSetup({ prompt: "Do it", permissionMode: "default" }, ["Read"]),
		).toEqual({ prompt: "Do it", allowedTools: ["Read"], withTool: false });
	});

	test.each(["default", "acceptEdits", "bypassPermissions"] as const)(
		"%s: the tool, allowed, with its instruction",
		(permissionMode) => {
			const setup = stepReportSetup(
				{ prompt: "Do it", permissionMode, stepReport: true },
				["Read", REPORT_TOOL_ID],
				REPORT_TOOL_ID,
			);
			expect(setup).toEqual({
				prompt: `Do it\n\n${TOOL_REPORT_INSTRUCTION}`,
				allowedTools: ["Read", REPORT_TOOL_ID],
				withTool: true,
			});
		},
	);

	test("allows the tool when no allowedTools are set", () => {
		expect(
			stepReportSetup(
				{ prompt: "p", permissionMode: "default", stepReport: true },
				undefined,
				REPORT_TOOL_ID,
			).allowedTools,
		).toEqual([REPORT_TOOL_ID]);
	});

	test("adds nothing to allowedTools when the harness has no id for the tool", () => {
		expect(
			stepReportSetup(
				{ prompt: "p", permissionMode: "default", stepReport: true },
				["Read"],
			).allowedTools,
		).toEqual(["Read"]);
	});

	test("plan mode reports with text, without the tool", () => {
		expect(
			stepReportSetup(
				{ prompt: "Plan it", permissionMode: "plan", stepReport: true },
				["Read"],
			),
		).toEqual({
			prompt: `Plan it\n\n${TEXT_REPORT_INSTRUCTION}`,
			allowedTools: ["Read"],
			withTool: false,
		});
	});
});

describe("parseStepReport", () => {
	test.each([
		[
			{ outcome: "pass", summary: "ok" },
			{ outcome: "pass", summary: "ok" },
		],
		[
			{ outcome: "needs-input", summary: " Which one? " },
			{ outcome: "needs-input", summary: "Which one?" },
		],
		[{ outcome: "PASS", summary: "ok" }, undefined],
		[{ outcome: "pass", summary: 3 }, undefined],
		[{ summary: "ok" }, undefined],
		[null, undefined],
		["pass", undefined],
	] as Array<[unknown, StepReport | undefined]>)("%p", (input, expected) => {
		expect(parseStepReport(input)).toEqual(expected);
	});
});

describe("parseTextReport", () => {
	test("reads the last marker line", () => {
		expect(
			parseTextReport(
				[
					'NIGHTSHIFT-REPORT: {"outcome": "fail", "summary": "first"}',
					"Then more work.",
					'  `NIGHTSHIFT-REPORT: {"outcome": "pass", "summary": "second"}`  ',
				].join("\n"),
			),
		).toEqual({ outcome: "pass", summary: "second" });
	});

	test.each([
		"No report here.",
		"NIGHTSHIFT-REPORT: not json",
		'NIGHTSHIFT-REPORT: {"outcome": "done", "summary": "x"}',
		'The marker NIGHTSHIFT-REPORT: {"outcome": "pass", "summary": "x"} mid-line',
	])("%s", (text) => {
		expect(parseTextReport(text)).toBeUndefined();
	});
});

describe("reportStepTool", () => {
	const tool = reportStepTool();

	test("is a server tool named report_step with a JSON schema", () => {
		expect(tool.name).toBe(REPORT_TOOL_NAME);
		expect(tool.inputSchema).toMatchObject({
			type: "object",
			required: ["outcome", "summary"],
		});
	});

	test("acknowledges a valid report and rejects an invalid one", async () => {
		const { execute } = tool;
		if (!execute) throw new Error("expected a server tool");
		expect(await execute({ outcome: "fail", summary: "x" })).toBe(REPORT_ACK);
		expect(() => execute({ outcome: "maybe" })).toThrow(/Invalid report/);
	});

	test("its rejection reads as a refused report", () => {
		const { execute } = tool;
		if (!execute) throw new Error("expected a server tool");
		let message = "";
		try {
			execute({ outcome: "maybe" });
		} catch (error) {
			message = (error as Error).message;
		}
		expect(isRefusedReport(`Tool execution failed: ${message}`)).toBe(true);
	});
});

describe("isRefusedReport", () => {
	test.each([
		"Permission to use mcp__tanstack__report_step has been denied.",
		"The user doesn't want to proceed with this tool use.",
		"InputValidationError: summary is missing",
		"MCP error -32602: Invalid params",
	])("refused: %s", (text) => {
		expect(isRefusedReport(text)).toBe(true);
	});

	test("data that does not match counts: the engine judges it", () => {
		expect(
			isRefusedReport(
				`Tool execution failed: ${INVALID_DATA_TEXT} data/permissions must be array.`,
			),
		).toBe(false);
	});

	test.each([
		'MCP server "tanstack" rejected the Authorization header in its config (update it, then run /mcp to reconnect)',
		"MCP error -32000: Connection closed",
		"Tool execution failed: fetch failed",
		"No such tool available: mcp__tanstack__report_step",
		"",
	])("lost on the way: %s", (text) => {
		expect(isRefusedReport(text)).toBe(false);
	});
});

describe("stepReport: true keeps today's tool", () => {
	test("the same description and input schema", () => {
		const tool = reportStepTool(true);
		expect(tool.description).toBe(
			"Report the outcome of your task to Night Shift. Call it exactly once, at the end.",
		);
		expect(tool.inputSchema).toEqual({
			type: "object",
			properties: {
				outcome: {
					type: "string",
					enum: ["pass", "fail", "needs-input"],
					description:
						'"pass": the task is done. "fail": it is not. "needs-input": a person must decide or provide something.',
				},
				summary: {
					type: "string",
					description: "One or two sentences about the result.",
				},
			},
			required: ["outcome", "summary"],
			additionalProperties: false,
		});
		expect(reportStepTool().inputSchema).toEqual(tool.inputSchema);
	});

	test("the instructions are today's texts", () => {
		expect(toolReportInstruction(DEFAULT_RULES)).toBe(TOOL_REPORT_INSTRUCTION);
		expect(textReportInstruction(DEFAULT_RULES)).toBe(TEXT_REPORT_INSTRUCTION);
	});

	test("an empty spec is the same as true", () => {
		expect(reportRules({})).toEqual(DEFAULT_RULES);
		expect(reportRules({ outcomes: [] })).toEqual(DEFAULT_RULES);
		expect(reportRules(false)).toBeUndefined();
		expect(
			stepReportSetup(
				{ prompt: "p", permissionMode: "auto", stepReport: {} },
				[],
			).prompt,
		).toBe(`p\n\n${TOOL_REPORT_INSTRUCTION}`);
	});
});

const REVIEW: StepReportSpec = {
	outcomes: [
		{ name: "approved", description: "the change can merge" },
		{ name: "changes-requested" },
	],
	output: {
		$schema: "https://json-schema.org/draft/2020-12/schema",
		type: "object",
		properties: { issues: { type: "array", items: { $ref: "#/$defs/issue" } } },
		required: ["issues"],
		$defs: { issue: { type: "string" } },
	},
};

describe("a spec with its own outcomes and an output schema", () => {
	const rules = reportRules(REVIEW) as ReportRules;

	test("the tool: outcome enum, outcomes in the description, data required", () => {
		const tool = reportStepTool(REVIEW);
		expect(tool.description).toContain(
			'Outcomes: "approved" (the change can merge), "changes-requested".',
		);
		expect(tool.inputSchema).toEqual({
			type: "object",
			properties: {
				outcome: {
					type: "string",
					enum: ["approved", "changes-requested"],
					description:
						'One of: "approved" (the change can merge), "changes-requested".',
				},
				summary: {
					type: "string",
					description: "One or two sentences about the result.",
				},
				data: {
					type: "object",
					properties: {
						issues: { type: "array", items: { $ref: "#/$defs/issue" } },
					},
					required: ["issues"],
					description: "The structured result of your task.",
				},
			},
			required: ["outcome", "summary", "data"],
			additionalProperties: false,
			$defs: { issue: { type: "string" } },
		});
	});

	test("the tool checks the outcome, that data is there, and its shape", async () => {
		const { execute } = reportStepTool(REVIEW);
		if (!execute) throw new Error("expected a server tool");
		expect(
			await execute({
				outcome: "approved",
				summary: "x",
				data: { issues: ["a"] },
			}),
		).toBe(REPORT_ACK);
		expect(
			await execute({
				outcome: "approved",
				summary: "x",
				data: JSON.stringify({ issues: [] }),
			}),
		).toBe(REPORT_ACK);
		expect(() =>
			execute({ outcome: "approved", summary: "x", data: "anything" }),
		).toThrow(INVALID_DATA_TEXT);
		expect(() =>
			execute({
				outcome: "approved",
				summary: "x",
				data: { issues: "two regressions" },
			}),
		).toThrow(
			`${INVALID_DATA_TEXT} data/issues must be array. Fix \`data\` so it matches the schema, then call report_step again.`,
		);
		expect(() =>
			execute({ outcome: "approved", summary: "x", data: { issues: [3] } }),
		).toThrow("data/issues/0 must be string");
		expect(() => execute({ outcome: "pass", summary: "x", data: {} })).toThrow(
			/"approved" \| "changes-requested"/,
		);
		expect(() => execute({ outcome: "approved", summary: "x" })).toThrow(
			/data/,
		);
	});

	test("the tool instruction names the outcomes and data", () => {
		const setup = stepReportSetup(
			{ prompt: "Review", permissionMode: "default", stepReport: REVIEW },
			undefined,
		);
		expect(setup.withTool).toBe(true);
		expect(setup.prompt).toBe(`Review\n\n${toolReportInstruction(rules)}`);
		expect(setup.prompt).toContain(
			'Pick the outcome that fits: "approved" (the change can merge), "changes-requested".',
		);
		expect(setup.prompt).toContain("`data`");
		expect(setup.prompt).not.toContain('"pass"');
	});

	test("plan mode: the text instruction carries the outcomes and the schema", () => {
		const setup = stepReportSetup(
			{ prompt: "Review", permissionMode: "plan", stepReport: REVIEW },
			undefined,
		);
		expect(setup.withTool).toBe(false);
		expect(setup.prompt).toContain(
			'NIGHTSHIFT-REPORT: {"outcome": "approved", "summary": "One or two sentences about the result.", "data": <the structured result>}',
		);
		expect(setup.prompt).toContain(JSON.stringify(REVIEW.output));
	});

	test.each([
		[
			{ outcome: "approved", summary: " ok ", data: { issues: [] } },
			{ outcome: "approved", summary: "ok", data: { issues: [] } },
		],
		[
			{ outcome: "changes-requested", summary: "x", data: null },
			{ outcome: "changes-requested", summary: "x", data: null },
		],
		[
			{ outcome: "approved", summary: "x", data: '{"issues": ["a"]}' },
			{ outcome: "approved", summary: "x", data: { issues: ["a"] } },
		],
		[
			{ outcome: "approved", summary: "x", data: "no issues" },
			{ outcome: "approved", summary: "x", data: "no issues" },
		],
		[{ outcome: "approved", summary: "x" }, undefined],
		[{ outcome: "pass", summary: "x", data: {} }, undefined],
	] as Array<[unknown, StepReport | undefined]>)(
		"parse %p",
		(input, expected) => {
			expect(parseStepReport(input, rules)).toEqual(expected);
		},
	);

	test("a text report with a custom outcome and data", () => {
		expect(
			parseTextReport(
				'Reviewed.\nNIGHTSHIFT-REPORT: {"outcome": "changes-requested", "summary": "Two.", "data": {"issues": ["a", "b"]}}',
				rules,
			),
		).toEqual({
			outcome: "changes-requested",
			summary: "Two.",
			data: { issues: ["a", "b"] },
		});
	});

	test("without an output schema, data is dropped", () => {
		const own = reportRules({ outcomes: [{ name: "done" }] }) as ReportRules;
		expect(
			parseStepReport({ outcome: "done", summary: "x", data: 1 }, own),
		).toEqual({ outcome: "done", summary: "x" });
		expect(reportInputSchema(own)).not.toHaveProperty("properties.data");
	});

	test("a string schema keeps JSON text as text", () => {
		const own = reportRules({ output: { type: "string" } }) as ReportRules;
		expect(
			parseStepReport({ outcome: "pass", summary: "x", data: "[1]" }, own),
		).toEqual({ outcome: "pass", summary: "x", data: "[1]" });
	});

	test("default outcomes with an output schema", () => {
		const own = reportRules({ output: { type: "array" } }) as ReportRules;
		expect(own.outcomes.map((o) => o.name)).toEqual([
			"pass",
			"fail",
			"needs-input",
		]);
		expect(toolReportInstruction(own)).toContain(TOOL_REPORT_INSTRUCTION);
		expect(reportInputSchema(own)).toMatchObject({
			properties: { data: { type: "array" } },
			required: ["outcome", "summary", "data"],
		});
	});
});

describe("a spec without an outcome (something else picks it)", () => {
	const spec: StepReportSpec = {
		outcome: false,
		output: { type: "object", properties: { pr: { type: "string" } } },
	};
	const rules = reportRules(spec) as ReportRules;

	test("the tool asks for summary and data only", () => {
		const tool = reportStepTool(spec);
		expect(tool.description).toBe(
			"Report the result of your task to Night Shift. Call it exactly once, at the end.",
		);
		expect(tool.inputSchema).toMatchObject({
			required: ["summary", "data"],
		});
		expect(
			(tool.inputSchema as { properties: Record<string, unknown> }).properties,
		).not.toHaveProperty("outcome");
	});

	test("a report without an outcome is valid, and its outcome is empty", () => {
		expect(
			parseStepReport({ summary: " done ", data: { pr: "1" } }, rules),
		).toEqual({
			outcome: "",
			summary: "done",
			data: { pr: "1" },
		});
		expect(
			parseStepReport({ outcome: "nope", summary: "x", data: {} }, rules)
				?.outcome,
		).toBe("");
	});

	test("the instructions do not ask for an outcome", () => {
		expect(toolReportInstruction(rules)).not.toContain("outcome");
		const text = textReportInstruction(rules);
		expect(text).toContain(
			'NIGHTSHIFT-REPORT: {"summary": "One or two sentences about the result.", "data": <the structured result>}',
		);
		expect(text).not.toContain("Pick the outcome");
	});
});

describe("learnings", () => {
	const rules = reportRules({ learnings: true }) as ReportRules;

	test("only a spec that allows them asks for them, in one sentence", () => {
		expect(reportRules(true)?.learnings).toBeUndefined();
		expect(TOOL_REPORT_INSTRUCTION).not.toContain("learnings");
		expect(rules.defaultOutcomes).toBe(true);
		const tool = toolReportInstruction(rules);
		expect(tool.startsWith(TOOL_REPORT_INSTRUCTION)).toBe(true);
		expect(tool.slice(TOOL_REPORT_INSTRUCTION.length)).toBe(
			" Leave `learnings` out, unless you learned a rule that a later run of this step needs and that still holds next month. Then add one short note for each rule: when it applies, what to do and why. Name the file, tool or command. Do not write what you did, or the state of today's item.",
		);
		expect(textReportInstruction(rules)).toContain('"learnings": ["…"]');
	});

	test("the tool takes them as an optional list of strings", () => {
		const schema = reportInputSchema(rules) as {
			properties: Record<string, { type: string }>;
			required: string[];
		};
		expect(schema.properties.learnings?.type).toBe("array");
		expect(schema.required).toEqual(["outcome", "summary"]);
	});

	test("one report carries at most 4 notes of 500 characters, the first ones", () => {
		const parsed = parseStepReport(
			{
				outcome: "pass",
				summary: "Done.",
				learnings: [
					"",
					"x".repeat(501),
					"y".repeat(500),
					...Array.from({ length: 12 }, (_, i) => `Note ${i}.`),
				],
			},
			rules,
		);
		expect(parsed?.learnings).toHaveLength(4);
		expect(parsed?.learnings?.[0]).toBe(`${"x".repeat(499)}…`);
		expect(parsed?.learnings?.[1]).toBe("y".repeat(500));
		expect(parsed?.learnings?.[3]).toBe("Note 1.");
	});

	test("a report keeps its notes, one line each, and drops what is not a note", () => {
		expect(
			parseStepReport(
				{
					outcome: "pass",
					summary: "Done.",
					learnings: ["  Tests run with\nbun test. ", "", 3, "Use pnpm."],
				},
				rules,
			),
		).toEqual({
			outcome: "pass",
			summary: "Done.",
			learnings: ["Tests run with bun test.", "Use pnpm."],
		});
		expect(
			parseStepReport(
				{ outcome: "pass", summary: "Done.", learnings: "x" },
				rules,
			),
		).toEqual({ outcome: "pass", summary: "Done." });
		expect(
			parseStepReport({ outcome: "pass", summary: "Done.", learnings: ["x"] }),
		).toEqual({ outcome: "pass", summary: "Done." });
	});

	test("a text report carries them too", () => {
		expect(
			parseTextReport(
				'Done.\nNIGHTSHIFT-REPORT: {"outcome": "pass", "summary": "Ok.", "learnings": ["Run make first."]}',
				rules,
			),
		).toEqual({
			outcome: "pass",
			summary: "Ok.",
			learnings: ["Run make first."],
		});
	});
});

describe("the brief of a question for a person (ask)", () => {
	const rules = reportRules({
		outcomes: [{ name: "pass" }, { name: "needs-input" }],
		ask: { outcome: "needs-input", choices: ["answer", "stop"] },
	}) as ReportRules;

	test("the tool takes it as an optional object, and the prompt asks for it", () => {
		const schema = reportInputSchema(rules) as {
			properties: Record<string, { type: string }>;
			required: string[];
		};
		expect(schema.properties.ask?.type).toBe("object");
		expect(schema.required).toEqual(["outcome", "summary"]);
		expect(toolReportInstruction(rules)).toContain(
			'When you report "needs-input", also fill `ask`',
		);
		const plain = reportInputSchema(DEFAULT_RULES) as {
			properties: Record<string, unknown>;
		};
		expect(plain.properties.ask).toBeUndefined();
	});

	test("a needs-input report keeps the parts of the right shape", () => {
		const parsed = parseStepReport(
			{
				outcome: "needs-input",
				summary: "Which one?",
				ask: {
					urgency: "now",
					situation: "  ",
					background: ["Checked CI (source: CI)", 3, ""],
					recommend: { choice: "answer", reason: "Pick one." },
					impacts: { stop: "It fails.", answer: 7 },
				},
			},
			rules,
		);
		expect(parsed?.ask).toEqual({
			urgency: "now",
			background: ["Checked CI (source: CI)"],
			recommend: { choice: "answer", reason: "Pick one." },
			impacts: { stop: "It fails." },
		});
	});

	test("another outcome, or rules without ask, keep no brief", () => {
		const ask = { urgency: "now" };
		expect(
			parseStepReport({ outcome: "pass", summary: "Done.", ask }, rules)?.ask,
		).toBeUndefined();
		expect(
			parseStepReport({ outcome: "needs-input", summary: "?", ask })?.ask,
		).toBeUndefined();
	});
});

describe("the notes of the brief", () => {
	const rules = reportRules({ notes: ["a1b2c3", "d4e5f6"] }) as ReportRules;

	test("only a session that got notes is asked which helped and which are wrong", () => {
		expect(reportRules(true)?.notes).toBeUndefined();
		expect(reportRules({ notes: [] })?.notes).toBeUndefined();
		expect(TOOL_REPORT_INSTRUCTION).not.toContain("helped");
		expect(toolReportInstruction(rules)).toEndWith(
			" The notes you got have an id in brackets. If a note helped you, add its id to `helped`. If a note is wrong, add its id to `wrong`. Leave both out otherwise.",
		);
		expect(textReportInstruction(rules)).toContain(
			'"helped": ["…"], "wrong": ["…"]',
		);
		const schema = reportInputSchema(rules) as {
			properties: Record<string, { type: string }>;
			required: string[];
		};
		expect(schema.properties.helped?.type).toBe("array");
		expect(schema.properties.wrong?.type).toBe("array");
		expect(schema.required).toEqual(["outcome", "summary"]);
	});

	test("a report keeps the ids of notes the session got, and a note in both lists is wrong", () => {
		expect(
			parseStepReport(
				{
					outcome: "pass",
					summary: "Done.",
					helped: ["[a1b2c3]", "d4e5f6", "000000", 7],
					wrong: [" d4e5f6 ", "d4e5f6"],
				},
				rules,
			),
		).toEqual({
			outcome: "pass",
			summary: "Done.",
			helped: ["a1b2c3"],
			wrong: ["d4e5f6"],
		});
		expect(
			parseStepReport(
				{ outcome: "pass", summary: "Done.", helped: "a1b2c3", wrong: [] },
				rules,
			),
		).toEqual({ outcome: "pass", summary: "Done." });
		expect(
			parseStepReport({ outcome: "pass", summary: "Done.", wrong: ["a1b2c3"] }),
		).toEqual({ outcome: "pass", summary: "Done." });
	});

	test("a text report carries them too", () => {
		expect(
			parseTextReport(
				'NIGHTSHIFT-REPORT: {"outcome": "pass", "summary": "Ok.", "wrong": ["a1b2c3"]}',
				rules,
			),
		).toEqual({ outcome: "pass", summary: "Ok.", wrong: ["a1b2c3"] });
	});
});
