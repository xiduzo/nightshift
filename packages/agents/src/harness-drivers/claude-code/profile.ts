import { isRecord } from "@nightshift/flows";
import type { BRIDGED_MCP_SERVER_NAME as ADAPTER_BRIDGE_NAME } from "@tanstack/ai-claude-code";
import type { AgentEvent, AgentUsage } from "../../port";
import {
	ARTIFACT_TOOL_NAME,
	asNumber,
	asString,
	failureKind,
	type HarnessProfile,
	parseLegacyResetAt,
	REPORT_TOOL_NAME,
	type SdkSignals,
	toEpochMs,
} from "../../session";

export const SESSION_ID_EVENT = "claude-code.session-id";

export const BRIDGED_MCP_SERVER_NAME: typeof ADAPTER_BRIDGE_NAME = "tanstack";

export const REPORT_TOOL_ID = `mcp__${BRIDGED_MCP_SERVER_NAME}__${REPORT_TOOL_NAME}`;

export const ARTIFACT_TOOL_ID = `mcp__${BRIDGED_MCP_SERVER_NAME}__${ARTIFACT_TOOL_NAME}`;

function resetAtFromInfo(info: unknown): number | undefined {
	if (!isRecord(info)) return undefined;
	const resetsAt = asNumber(info.resetsAt);
	return resetsAt === undefined ? undefined : toEpochMs(resetsAt);
}

function assistantText(message: Record<string, unknown>): string {
	const inner = message.message;
	if (!isRecord(inner) || !Array.isArray(inner.content)) return "";
	return inner.content
		.map((block) =>
			isRecord(block) && block.type === "text"
				? (asString(block.text) ?? "")
				: "",
		)
		.join("")
		.trim();
}

function tokensOf(usage: Record<string, unknown>): AgentUsage {
	const cacheReadTokens = asNumber(usage.cache_read_input_tokens) ?? 0;
	const cacheWriteTokens = asNumber(usage.cache_creation_input_tokens) ?? 0;
	const cacheWrite1hTokens = isRecord(usage.cache_creation)
		? asNumber(usage.cache_creation.ephemeral_1h_input_tokens)
		: undefined;
	return {
		inputTokens:
			(asNumber(usage.input_tokens) ?? 0) + cacheReadTokens + cacheWriteTokens,
		outputTokens: asNumber(usage.output_tokens) ?? 0,
		cacheReadTokens,
		cacheWriteTokens,
		...(cacheWrite1hTokens !== undefined ? { cacheWrite1hTokens } : {}),
	};
}

type ResultCost = (message: Record<string, unknown>) => number | undefined;

const sessionTotal: ResultCost = (message) => asNumber(message.total_cost_usd);

function costSinceLastResult(
	message: Record<string, unknown>,
): number | undefined {
	const models = message.model_usage_since_last_result;
	if (!isRecord(models)) return undefined;
	let cost = 0;
	for (const model of Object.values(models)) {
		const usd = isRecord(model) ? asNumber(model.costUSD) : undefined;
		if (usd === undefined) return undefined;
		cost += usd;
	}
	return cost;
}

function costOfThisCall(): ResultCost {
	let spent: number | undefined = 0;
	return (message) => {
		const added = costSinceLastResult(message);
		spent =
			spent === undefined || added === undefined ? undefined : spent + added;
		return spent;
	};
}

function usageFromSdkResult(
	message: Record<string, unknown>,
	costOf: ResultCost,
): AgentUsage | undefined {
	const costUsd = costOf(message);
	if (!isRecord(message.usage)) return undefined;
	return {
		...tokensOf(message.usage),
		...(costUsd !== undefined ? { costUsd } : {}),
	};
}

function sumTokens(usages: Iterable<AgentUsage>): AgentUsage {
	const total = {
		inputTokens: 0,
		outputTokens: 0,
		cacheReadTokens: 0,
		cacheWriteTokens: 0,
		cacheWrite1hTokens: 0,
	};
	for (const usage of usages) {
		total.inputTokens += usage.inputTokens;
		total.outputTokens += usage.outputTokens;
		total.cacheReadTokens += usage.cacheReadTokens ?? 0;
		total.cacheWriteTokens += usage.cacheWriteTokens ?? 0;
		total.cacheWrite1hTokens += usage.cacheWrite1hTokens ?? 0;
	}
	return total;
}

const STOPPED_EARLY =
	"Claude Code stopped before the agent finished, and gave no reason.";
const REACHED_LIMIT = "Claude Code reached its usage limit.";
const LOST_CONNECTION = "Claude Code lost its connection.";
const OWN_MODEL = "<synthetic>";

type TurnEnd = { stopReason?: string; apiError: boolean; said?: string };

function isApiError(message: Record<string, unknown>): boolean {
	return (
		asString(message.error) !== undefined ||
		message.is_api_error_message === true
	);
}

function agentModel(message: Record<string, unknown>): boolean {
	const model = isRecord(message.message)
		? asString(message.message.model)
		: undefined;
	return model !== undefined && model !== "" && model !== OWN_MODEL;
}

function followTurn(turn: TurnEnd, message: unknown): TurnEnd {
	if (!isRecord(message) || asString(message.parent_tool_use_id)) return turn;
	if (message.type === "assistant") {
		const apiError = isApiError(message);
		const { stopReason } = turn;
		const kept = stopReason === undefined ? {} : { stopReason };
		if (apiError || !agentModel(message)) return { ...kept, apiError };
		const said = assistantText(message) || turn.said;
		return { ...kept, apiError, ...(said ? { said } : {}) };
	}
	if (message.type !== "stream_event" || !isRecord(message.event)) return turn;
	const event = message.event;
	if (event.type === "message_start") {
		const { apiError, said } = turn;
		return { apiError, ...(said !== undefined ? { said } : {}) };
	}
	if (event.type !== "message_delta" || !isRecord(event.delta)) return turn;
	const stopReason = asString(event.delta.stop_reason);
	return stopReason ? { ...turn, stopReason } : turn;
}

function endedWell(result: Record<string, unknown>, turn: TurnEnd): boolean {
	const stopReason = asString(result.stop_reason) ?? turn.stopReason;
	return (
		result.subtype === "success" && stopReason === "end_turn" && !turn.apiError
	);
}

function observeSdkMessage(
	signals: SdkSignals,
	message: unknown,
	costOf: ResultCost,
	turn: TurnEnd,
): SdkSignals {
	if (!isRecord(message)) return signals;

	if (message.type === "rate_limit_event") {
		const info = message.rate_limit_info;
		if (!isRecord(info) || info.status !== "rejected") return signals;
		const resetAt = resetAtFromInfo(info);
		return resetAt === undefined
			? signals
			: { ...signals, rejectedResetAt: resetAt };
	}

	if (message.type === "assistant") {
		const isLimit =
			message.error === "rate_limit" ||
			message.api_error === "usage_limit_reached";
		if (!isLimit) {
			const error = asString(message.error);
			if (!error) return signals;
			const text = assistantText(message);
			const isNetwork =
				error === "server_error" ||
				failureKind(text) === "network" ||
				failureKind(error) === "network";
			return isNetwork
				? {
						...signals,
						networkError: text || "Claude Code could not reach its API",
					}
				: signals;
		}
		const params = message.api_error_params;
		const resetAt = isRecord(params)
			? resetAtFromInfo(params.rate_limit_info)
			: undefined;
		const text = assistantText(message);
		return {
			...signals,
			usageLimit: {
				message: text || "Claude Code usage limit reached",
				...(resetAt !== undefined
					? { resetAt }
					: parseLegacyResetAt(text) !== undefined
						? { resetAt: parseLegacyResetAt(text) }
						: {}),
			},
		};
	}

	if (message.type === "result") {
		const resultUsage = usageFromSdkResult(message, costOf);
		const resultText = asString(message.result);
		const next: SdkSignals = {
			...signals,
			...(resultUsage ? { resultUsage } : {}),
			...(resultText !== undefined ? { resultText } : {}),
		};
		const limit =
			message.subtype === "error_max_turns"
				? "turns"
				: message.subtype === "error_max_budget_usd"
					? "budget"
					: undefined;
		if (limit) return { ...next, limit };
		const failed =
			(message.is_error === true && !endedWell(message, turn)) ||
			(typeof message.subtype === "string" && message.subtype !== "success");
		if (!failed) return next;
		const errors = Array.isArray(message.errors)
			? message.errors.filter((e): e is string => typeof e === "string")
			: [];
		const reason = resultText?.trim();
		const agentWords =
			!turn.apiError && turn.said !== undefined && reason === turn.said;
		const stopped =
			next.rejectedResetAt !== undefined
				? REACHED_LIMIT
				: next.networkError !== undefined
					? LOST_CONNECTION
					: STOPPED_EARLY;
		const text =
			(agentWords ? undefined : reason) ||
			errors.join("; ") ||
			(message.subtype === "success"
				? stopped
				: `Claude Code run failed: ${String(message.subtype)}`);
		return { ...next, resultError: text };
	}

	return signals;
}

function claudeCallUsage(
	message: unknown,
	current: Map<string, string>,
): { id: string; usage: AgentUsage } | undefined {
	if (!isRecord(message)) return undefined;
	const stream = asString(message.parent_tool_use_id) ?? "";
	const call = (id: unknown, usage: unknown) => {
		const callId = asString(id);
		return callId && isRecord(usage)
			? { id: callId, usage: tokensOf(usage) }
			: undefined;
	};
	if (message.type === "assistant" && isRecord(message.message)) {
		return call(message.message.id, message.message.usage);
	}
	if (message.type !== "stream_event" || !isRecord(message.event)) {
		return undefined;
	}
	const event = message.event;
	if (event.type === "message_start" && isRecord(event.message)) {
		const id = asString(event.message.id);
		if (id) current.set(stream, id);
		return call(id, event.message.usage);
	}
	if (event.type === "message_delta") {
		return call(current.get(stream), event.usage);
	}
	return undefined;
}

export function createClaudeCodeObserver(session: {
	resumed: boolean;
}): (signals: SdkSignals, message: unknown) => SdkSignals {
	const calls = new Map<string, AgentUsage>();
	const current = new Map<string, string>();
	const costOf = session.resumed ? costOfThisCall() : sessionTotal;
	let turn: TurnEnd = { apiError: false };
	return (signals, message) => {
		turn = followTurn(turn, message);
		const next = observeSdkMessage(signals, message, costOf, turn);
		const call = claudeCallUsage(message, current);
		if (!call) return next;
		const before = calls.get(call.id);
		calls.set(call.id, {
			...before,
			...call.usage,
			outputTokens: Math.max(
				before?.outputTokens ?? 0,
				call.usage.outputTokens,
			),
		});
		return { ...next, liveUsage: sumTokens(calls.values()) };
	};
}

function resultText(content: unknown): string {
	if (typeof content === "string") return content;
	if (!Array.isArray(content)) return JSON.stringify(content ?? "");
	return content
		.map((block) =>
			isRecord(block) && block.type === "text"
				? (asString(block.text) ?? "")
				: "",
		)
		.join("\n");
}

function toolNameOf(name: string): string {
	const prefix = `mcp__${BRIDGED_MCP_SERVER_NAME}__`;
	return name.startsWith(prefix) ? name.slice(prefix.length) : name;
}

export function createClaudeCodeSubagentReader(): (
	message: unknown,
) => AgentEvent[] {
	let blocks = 0;
	return (message) => {
		if (!isRecord(message)) return [];
		const parentToolCallId = asString(message.parent_tool_use_id);
		if (!parentToolCallId) return [];
		const inner = message.message;
		if (!isRecord(inner) || !Array.isArray(inner.content)) return [];
		const events: AgentEvent[] = [];
		if (message.type === "assistant") {
			const id = asString(inner.id) ?? parentToolCallId;
			for (const block of inner.content) {
				if (!isRecord(block)) continue;
				const text =
					block.type === "text"
						? asString(block.text)
						: block.type === "thinking"
							? asString(block.thinking)
							: undefined;
				if (text) {
					blocks += 1;
					events.push({
						type: block.type === "text" ? "text" : "thinking",
						messageId: `${id}:${blocks}`,
						delta: text,
						parentToolCallId,
					});
					continue;
				}
				const toolCallId = asString(block.id);
				const name = asString(block.name);
				if (block.type !== "tool_use" || !toolCallId || !name) continue;
				const tool = toolNameOf(name);
				events.push(
					{ type: "tool-start", toolCallId, name: tool, parentToolCallId },
					{
						type: "tool-end",
						toolCallId,
						name: tool,
						input: block.input ?? {},
						parentToolCallId,
					},
				);
			}
		} else if (message.type === "user") {
			for (const block of inner.content) {
				if (!isRecord(block) || block.type !== "tool_result") continue;
				const toolCallId = asString(block.tool_use_id);
				if (!toolCallId) continue;
				events.push({
					type: "tool-result",
					toolCallId,
					content: resultText(block.content),
					...(block.is_error === true ? { isError: true as const } : {}),
					parentToolCallId,
				});
			}
		}
		return events;
	};
}

export const CLAUDE_CODE_PROFILE: HarnessProfile = {
	label: "Claude Code",
	sessionEvent: SESSION_ID_EVENT,
	createObserver: createClaudeCodeObserver,
	createEventReader: createClaudeCodeSubagentReader,
	reportToolId: REPORT_TOOL_ID,
	artifactToolId: ARTIFACT_TOOL_ID,
	bridgedToolId: (name) => `mcp__${BRIDGED_MCP_SERVER_NAME}__${name}`,
};
