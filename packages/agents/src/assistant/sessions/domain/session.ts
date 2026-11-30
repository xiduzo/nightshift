import type { AssistantUsage } from "@nightshift/flows";
import { formatDateTime } from "@nightshift/time";

type AgentErrorKind = "aborted" | "usage-limit" | "network" | "harness";

export type SessionLimits = { turns?: number; usd?: number };

export const AT_LIMIT =
	"The agent reached the most it may use for one answer. Ask again to continue.";

export type AssistantReport = { summary: string; data?: unknown };

export type AssistantSessionEvent =
	| { type: "session"; sessionId: string }
	| { type: "activity"; text: string }
	| { type: "text"; delta: string }
	| { type: "usage"; usage: AssistantUsage }
	| {
			type: "error";
			code?: "limit";
			message: string;
			sessionId: string | null;
	  }
	| {
			type: "end";
			sessionId: string;
			report: AssistantReport | null;
			text: string;
	  };

export function endAtLimit(sessionId: string | null): AssistantSessionEvent {
	return { type: "error", code: "limit", message: AT_LIMIT, sessionId };
}

export function sessionErrorMessage(
	kind: AgentErrorKind,
	message: string,
	resetAt?: number,
): string {
	switch (kind) {
		case "aborted":
			return "Stopped.";
		case "usage-limit":
			return resetAt
				? `This agent reached its usage limit until ${formatDateTime(resetAt)}. Try again then, or choose another agent.`
				: "This agent reached its usage limit. Try again later, or choose another agent.";
		case "network":
			return "Night Shift could not reach the model. Check the internet connection, then try again.";
		default:
			return message.trim() || "The agent stopped with an error.";
	}
}

export function settleUsage(
	live: AssistantUsage | null,
	end: AssistantUsage,
): AssistantUsage {
	if (
		!live ||
		(end.inputTokens >= live.inputTokens &&
			end.outputTokens >= live.outputTokens)
	) {
		return end;
	}
	const costs = [live.costUsd, end.costUsd].filter(
		(cost): cost is number => cost !== undefined,
	);
	return {
		inputTokens: Math.max(live.inputTokens, end.inputTokens),
		outputTokens: Math.max(live.outputTokens, end.outputTokens),
		...(costs.length > 0 ? { costUsd: Math.max(...costs) } : {}),
	};
}
