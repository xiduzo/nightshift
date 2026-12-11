import { describe, expect, test } from "bun:test";
import { createTranslator } from "../../session/translate";
import {
	CLAUDE_CODE_PROFILE,
	createClaudeCodeSubagentReader,
	REPORT_TOOL_ID,
} from "./profile";

describe("the Claude Code subagent reader", () => {
	test("turns a subagent's messages into events with its Task call", () => {
		const read = createClaudeCodeSubagentReader();
		const assistant = (content: unknown[]) => ({
			type: "assistant",
			parent_tool_use_id: "task-1",
			message: { id: "msg-1", content },
		});
		expect([
			...read(
				assistant([
					{
						type: "thinking",
						thinking: "Look at the tests.",
						signature: "sig",
					},
					{ type: "redacted_thinking", data: "EqQBCipher" },
					{ type: "thinking", thinking: "", signature: "sig" },
				]),
			),
			...read(assistant([{ type: "text", text: "I read it." }])),
			...read(
				assistant([
					{
						type: "tool_use",
						id: "s-c1",
						name: "mcp__tanstack__save_artifact",
						input: { name: "a" },
					},
				]),
			),
			...read({
				type: "user",
				parent_tool_use_id: "task-1",
				message: {
					role: "user",
					content: [
						{
							type: "tool_result",
							tool_use_id: "s-c1",
							content: [
								{ type: "text", text: "saved" },
								{ type: "text", text: "twice" },
							],
							is_error: true,
						},
					],
				},
			}),
		]).toEqual([
			{
				type: "thinking",
				messageId: "msg-1:1",
				delta: "Look at the tests.",
				parentToolCallId: "task-1",
			},
			{
				type: "text",
				messageId: "msg-1:2",
				delta: "I read it.",
				parentToolCallId: "task-1",
			},
			{
				type: "tool-start",
				toolCallId: "s-c1",
				name: "save_artifact",
				parentToolCallId: "task-1",
			},
			{
				type: "tool-end",
				toolCallId: "s-c1",
				name: "save_artifact",
				input: { name: "a" },
				parentToolCallId: "task-1",
			},
			{
				type: "tool-result",
				toolCallId: "s-c1",
				content: "saved\ntwice",
				isError: true,
				parentToolCallId: "task-1",
			},
		]);
	});

	test("reads nothing from the session agent's own messages or partial ones", () => {
		const read = createClaudeCodeSubagentReader();
		expect(
			read({
				type: "assistant",
				parent_tool_use_id: null,
				message: { id: "m", content: [{ type: "text", text: "hi" }] },
			}),
		).toEqual([]);
		expect(
			read({
				type: "stream_event",
				parent_tool_use_id: "task-1",
				event: {
					type: "content_block_delta",
					index: 0,
					delta: { type: "text_delta", text: "hi" },
				},
			}),
		).toEqual([]);
		expect(read({ type: "result", subtype: "success" })).toEqual([]);
		expect(
			read({
				type: "user",
				parent_tool_use_id: "task-1",
				message: { role: "user", content: [{ type: "text", text: "Do x." }] },
			}),
		).toEqual([]);
	});
});

describe("the Claude Code profile", () => {
	test("the report tool id is the bridged MCP name", () => {
		expect(REPORT_TOOL_ID).toBe("mcp__tanstack__report_step");
		expect(CLAUDE_CODE_PROFILE.reportToolId).toBe(REPORT_TOOL_ID);
	});

	test("a report under the bridged MCP name counts", () => {
		const t = createTranslator({
			fallbackSessionId: "f",
			stepReport: true,
			profile: CLAUDE_CODE_PROFILE,
		});
		const input = { outcome: "pass", summary: "Done." };
		const events = [
			{
				type: "TOOL_CALL_START",
				toolCallId: "c-1",
				toolCallName: REPORT_TOOL_ID,
			},
			{ type: "TOOL_CALL_END", toolCallId: "c-1", input },
			{
				type: "TOOL_CALL_RESULT",
				toolCallId: "c-1",
				content: "Step report recorded.",
			},
		].flatMap((chunk) => t.push(chunk));
		expect(events.filter((e) => e.type !== "session")).toEqual([]);
		expect(t.finish({ aborted: false })).toContainEqual({
			type: "report",
			outcome: "pass",
			summary: "Done.",
		});
	});
});

describe("the cost of a Claude Code session", () => {
	const session = {
		type: "CUSTOM",
		name: "claude-code.session-id",
		value: { sessionId: "s-1", model: "claude-opus-5-5" },
	};
	const result = (totalCostUsd: number, added?: Record<string, number>) => ({
		type: "result",
		subtype: "success",
		is_error: false,
		total_cost_usd: totalCostUsd,
		usage: { input_tokens: 10, output_tokens: 5 },
		...(added
			? {
					model_usage_since_last_result: Object.fromEntries(
						Object.entries(added).map(([model, costUSD]) => [
							model,
							{ costUSD },
						]),
					),
				}
			: {}),
	});
	const finishedCost = (resumed: boolean, results: unknown[]) => {
		const t = createTranslator({
			fallbackSessionId: "f",
			profile: CLAUDE_CODE_PROFILE,
			resumed,
		});
		t.push(session);
		for (const message of results) {
			t.observeSdk(message);
			t.push({
				type: "RUN_FINISHED",
				usage: {
					promptTokens: 10,
					completionTokens: 5,
					providerUsageDetails: {
						totalCostUsd: (message as { total_cost_usd: number })
							.total_cost_usd,
					},
				},
			});
		}
		const end = t.finish({ aborted: false }).at(-1);
		return end?.type === "finished" ? end.usage?.costUsd : "not finished";
	};

	test("a new session costs the total that Claude Code reports", () => {
		expect(finishedCost(false, [result(13.7994, { opus: 1.5543 })])).toBe(
			13.7994,
		);
	});

	test("a continued session costs what its result added, not the running total", () => {
		expect(
			finishedCost(true, [result(1.4908096, { opus: 0.15, haiku: 0.0088978 })]),
		).toBeCloseTo(0.1588978, 10);
	});

	test("a continued session with two results costs what both added", () => {
		expect(
			finishedCost(true, [
				result(1.4908096, { opus: 0.1588978 }),
				result(1.9134456, { opus: 0.422636 }),
			]),
		).toBeCloseTo(0.5815338, 10);
	});

	test("a continued session of a Claude Code that does not say what a result added reports no cost", () => {
		expect(finishedCost(true, [result(1.4908096)])).toBeUndefined();
	});
});
