import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AgentEvent, AgentSessionInput } from "../../port/types";
import { createTranslator } from "../../session/translate";
import { fakeBin } from "../../testing/fixtures/bin";
import { claudeCodeHarness } from "./harness";
import { CLAUDE_CODE_PROFILE } from "./profile";

let dir: string;
let cwd: string;

beforeEach(async () => {
	dir = await mkdtemp(join(tmpdir(), "nightshift-turn-end-"));
	cwd = await mkdtemp(join(tmpdir(), "nightshift-turn-end-cwd-"));
});

afterEach(async () => {
	await rm(dir, { recursive: true, force: true });
	await rm(cwd, { recursive: true, force: true });
});

async function sessionOf(
	env: Record<string, string>,
	overrides: Partial<AgentSessionInput> = {},
): Promise<AgentEvent[]> {
	const claude = await fakeBin(dir, "claude", "fake-claude", env);
	const events: AgentEvent[] = [];
	for await (const event of claudeCodeHarness({ claudeExecutable: claude }).run(
		{
			cwd,
			prompt: "Do the thing",
			model: "haiku",
			permissionMode: "default",
			signal: new AbortController().signal,
			...overrides,
		},
	)) {
		events.push(event);
	}
	return events;
}

const report = JSON.stringify([
	{ name: "report_step", arguments: { outcome: "pass", summary: "Done." } },
]);

describe("a Claude Code turn that ended well and that Claude Code marks as an error", () => {
	test("the session finishes, with its report and the cost that Claude Code reports", async () => {
		const events = await sessionOf(
			{
				FAKE_CLAUDE_IS_ERROR: "1",
				FAKE_CLAUDE_RESULT: "The check is done. Two commands were refused.",
				FAKE_CLAUDE_COST_USD: "0.25",
				FAKE_CLAUDE_CALLS: report,
			},
			{ stepReport: true },
		);

		expect(events.filter((event) => event.type === "report")).toEqual([
			{ type: "report", outcome: "pass", summary: "Done." },
		]);
		expect(events.at(-1)).toMatchObject({
			type: "finished",
			usage: { costUsd: 0.25 },
		});
	}, 30_000);
});

describe("a Claude Code turn that failed", () => {
	test("the session fails with the reason that Claude Code gives", async () => {
		const events = await sessionOf({
			FAKE_CLAUDE_RESULT_ERROR: "Not logged in · Please run /login",
		});

		expect(events.at(-1)).toEqual({
			type: "error",
			kind: "harness",
			message: "Not logged in · Please run /login",
		});
	}, 30_000);
});

describe("what Claude Code says about the end of a turn", () => {
	const session = {
		type: "CUSTOM",
		name: "claude-code.session-id",
		value: { sessionId: "s-1", model: "claude-sonnet-5-5" },
	};
	const lastWords = "The check is done.";
	const markedAsError = {
		type: "result",
		subtype: "success",
		is_error: true,
		result: lastWords,
		total_cost_usd: 0.5,
		usage: { input_tokens: 10, output_tokens: 5 },
	};
	const messageEnd = (stopReason: string, parent: string | null = null) => ({
		type: "stream_event",
		parent_tool_use_id: parent,
		event: { type: "message_delta", delta: { stop_reason: stopReason } },
	});
	const assistant = (extra: Record<string, unknown> = {}) => ({
		type: "assistant",
		parent_tool_use_id: null,
		message: {
			id: "m-1",
			model: "claude-sonnet-5-5",
			content: [{ type: "text", text: lastWords }],
		},
		...extra,
	});
	const says = (
		text: string,
		model: string | null,
		extra: Record<string, unknown> = {},
	) => ({
		type: "assistant",
		parent_tool_use_id: null,
		message: {
			id: "m-9",
			...(model === null ? {} : { model }),
			content: [{ type: "text", text }],
		},
		...extra,
	});
	const end = (messages: unknown[]) => {
		const translator = createTranslator({
			fallbackSessionId: "f",
			profile: CLAUDE_CODE_PROFILE,
		});
		translator.push(session);
		for (const message of messages) translator.observeSdk(message);
		translator.push({ type: "RUN_FINISHED" });
		return translator.finish({ aborted: false }).at(-1);
	};
	const failed: AgentEvent = {
		type: "error",
		kind: "harness",
		message: lastWords,
	};
	const stoppedEarly: AgentEvent = {
		type: "error",
		kind: "harness",
		message:
			"Claude Code stopped before the agent finished, and gave no reason.",
	};

	test("the result names the end of the turn: finished, with the reported cost", () => {
		expect(end([{ ...markedAsError, stop_reason: "end_turn" }])).toMatchObject({
			type: "finished",
			usage: { costUsd: 0.5 },
		});
	});

	test("only the last message names the end of the turn: finished", () => {
		expect(
			end([messageEnd("end_turn"), assistant(), markedAsError]),
		).toMatchObject({ type: "finished", usage: { costUsd: 0.5 } });
	});

	test("nothing says that the agent ended its turn: failed", () => {
		expect(end([markedAsError])).toEqual(failed);
	});

	test("the agent stopped in the middle of a tool call: failed", () => {
		expect(end([messageEnd("tool_use"), assistant(), markedAsError])).toEqual(
			stoppedEarly,
		);
		expect(
			end([assistant(), { ...markedAsError, stop_reason: "tool_use" }]),
		).toEqual(stoppedEarly);
	});

	test("only a subagent ended its turn: failed", () => {
		expect(
			end([assistant(), messageEnd("end_turn", "task-1"), markedAsError]),
		).toEqual(stoppedEarly);
	});

	test("the last words of the agent are not the reason of a failure", () => {
		const words =
			"I found the cause. The API answers 429 when the quota is used up, and then the connection is reset.";
		expect(
			end([
				messageEnd("tool_use"),
				says(words, "claude-sonnet-5-5"),
				{ ...markedAsError, result: `${words}\n` },
			]),
		).toEqual(stoppedEarly);
	});

	const ownTexts: [string, "usage-limit" | "network" | "harness"][] = [
		["Claude AI usage limit reached|1760000000", "usage-limit"],
		["You've hit your limit · resets 3pm", "usage-limit"],
		["API Error: Connection error.", "network"],
		["API Error: 529 Overloaded. This is a server-side issue.", "network"],
		["Not logged in · Please run /login", "harness"],
		["Credit balance is too low", "harness"],
	];
	const marks: [string, string | null, Record<string, unknown>][] = [
		["the synthetic model and no error field", "<synthetic>", {}],
		[
			"the synthetic model and an error field",
			"<synthetic>",
			{ error: "unknown" },
		],
		[
			"a model name and an error field",
			"claude-sonnet-5-5",
			{ error: "unknown" },
		],
		[
			"a model name and the API error mark",
			"claude-sonnet-5-5",
			{ is_api_error_message: true },
		],
		["no model and no error field", null, {}],
	];
	for (const [mark, model, extra] of marks) {
		test(`a text of Claude Code keeps its words and its class: a message with ${mark}`, () => {
			for (const [text, kind] of ownTexts) {
				for (const stop of ["stop_sequence", "tool_use"]) {
					expect(
						end([
							assistant(),
							says(text, model, extra),
							{ ...markedAsError, result: text, stop_reason: stop },
						]),
					).toMatchObject({ type: "error", kind, message: text });
				}
			}
		});
	}

	test("the streams that Claude Code 2.1.358 sends for a failed request keep their words and class", () => {
		const own = {
			model: "<synthetic>",
			role: "assistant",
			stop_reason: "stop_sequence",
			stop_sequence: "",
			type: "message",
		};
		const recorded = (
			text: string,
			fields: Record<string, unknown>,
			status: number | null,
		) => [
			{
				type: "assistant",
				parent_tool_use_id: null,
				is_api_error_message: true,
				...fields,
				message: { id: "m-e", ...own, content: [{ type: "text", text }] },
			},
			{
				...markedAsError,
				result: text,
				stop_reason: "stop_sequence",
				api_error_status: status,
			},
		];
		const refused =
			"API Error: Connection refused — a firewall or proxy may be blocking it (ECONNREFUSED)";
		expect(
			end(
				recorded(
					refused,
					{ error: "server_error", api_error: "connection_failed" },
					null,
				),
			),
		).toMatchObject({ type: "error", kind: "network", message: refused });
		const rejected =
			"API Error: Request rejected (429) · This request would exceed your account's rate limit. Please try again later.";
		expect(
			end(
				recorded(rejected, { error: "rate_limit", api_error_status: 429 }, 429),
			),
		).toMatchObject({ type: "error", kind: "usage-limit", message: rejected });
		const key = "Invalid API key · Fix external API key";
		expect(
			end(recorded(key, { error: "authentication_failed" }, 401)),
		).toMatchObject({ type: "error", kind: "harness", message: key });
	});

	test("a refused usage limit with the words of the agent as its text says that the limit is reached", () => {
		expect(
			end([
				{
					type: "rate_limit_event",
					rate_limit_info: { status: "rejected", resetsAt: 1_760_000_100 },
				},
				messageEnd("tool_use"),
				assistant(),
				markedAsError,
			]),
		).toEqual({
			type: "error",
			kind: "usage-limit",
			message: "Claude Code reached its usage limit.",
			resetAt: 1_760_000_100_000,
		});
	});

	test("a reason that Claude Code gives stays the error text", () => {
		const reason = "Not logged in · Please run /login";
		expect(
			end([
				messageEnd("tool_use"),
				assistant(),
				{ ...markedAsError, result: reason },
			]),
		).toEqual({ type: "error", kind: "harness", message: reason });
		expect(
			end([
				messageEnd("end_turn"),
				assistant(),
				{
					type: "assistant",
					parent_tool_use_id: null,
					error: "rate_limit_exceeded",
					message: { id: "m-3", content: [{ type: "text", text: reason }] },
				},
				{ ...markedAsError, result: "API Error: 429 Too many requests" },
			]),
		).toMatchObject({ type: "error", kind: "usage-limit" });
	});

	test("the last message is an API error after a turn that ended: failed", () => {
		expect(
			end([
				messageEnd("end_turn"),
				assistant(),
				assistant({ error: "invalid_request" }),
				{ ...markedAsError, stop_reason: "end_turn" },
			]),
		).toEqual(failed);
	});

	test("an API error that the agent got past does not fail a turn that ended well", () => {
		expect(
			end([
				assistant({ error: "invalid_request" }),
				assistant(),
				{ ...markedAsError, stop_reason: "end_turn" },
			]),
		).toMatchObject({ type: "finished" });
	});

	test("a result of another kind stays a failure", () => {
		expect(
			end([
				{
					type: "result",
					subtype: "error_during_execution",
					is_error: true,
					stop_reason: "end_turn",
					errors: ["Claude Code process ended"],
				},
			]),
		).toMatchObject({ type: "error", kind: "harness" });
	});
});
