import type { AgentProfileSettings, AssistantUsage } from "@nightshift/flows";
import type { AgentHarness, AgentUsage, BridgedTool } from "../../../port";
import {
	type AssistantReport,
	type AssistantSessionEvent,
	endAtLimit,
	type SessionLimits,
	sessionErrorMessage,
	settleUsage,
} from "../domain/session";

export type AssistantSessionInput = {
	harness: AgentHarness;
	profile: Pick<AgentProfileSettings, "model" | "effort">;
	cwd: string;
	prompt: string;
	resumeSessionId?: string;
	tools?: readonly BridgedTool[];
	describeTool?: (name: string, input: unknown) => string | undefined;
	report?: { output?: Record<string, unknown> };
	limits?: SessionLimits;
	signal: AbortSignal;
};

export type SessionPorts = {
	activityOf(
		name: string,
		input: unknown,
		cwd: string,
		describe?: (name: string, input: unknown) => string | undefined,
	): string | null;
	costOf(usage: AgentUsage, model: string | null): number | null;
};

function usageOf(costUsd: number | null, usage: AgentUsage): AssistantUsage {
	return {
		inputTokens: usage.inputTokens,
		outputTokens: usage.outputTokens,
		...(costUsd !== null ? { costUsd } : {}),
	};
}

export const runSession = (ports: SessionPorts) =>
	async function* (
		input: AssistantSessionInput,
	): AsyncGenerator<AssistantSessionEvent> {
		const { harness, profile, cwd, limits } = input;
		const stop = new AbortController();
		const signal = AbortSignal.any([input.signal, stop.signal]);
		let turns = 0;
		let sessionId: string | null = input.resumeSessionId ?? null;
		let model: string | null = profile.model;
		let report: AssistantReport | null = null;
		let text = "";
		let lastMessage: string | null = null;
		let lastActivity: string | null = null;
		let live: AssistantUsage | null = null;
		try {
			const events = harness.run({
				cwd,
				prompt: input.prompt,
				model: profile.model,
				...(profile.effort ? { effort: profile.effort } : {}),
				permissionMode: "default",
				readOnly: true,
				...(input.resumeSessionId
					? { resumeSessionId: input.resumeSessionId }
					: {}),
				...(input.report
					? {
							stepReport: {
								outcome: false,
								...(input.report.output ? { output: input.report.output } : {}),
							},
						}
					: {}),
				...(input.tools && input.tools.length > 0
					? { tools: input.tools }
					: {}),
				...(limits?.turns !== undefined ? { maxTurns: limits.turns } : {}),
				...(limits?.usd !== undefined ? { maxBudgetUsd: limits.usd } : {}),
				signal,
			});
			for await (const event of events) {
				switch (event.type) {
					case "session":
						sessionId = event.sessionId;
						if (event.model) model = event.model;
						yield { type: "session", sessionId: event.sessionId };
						break;
					case "text": {
						if (event.parentToolCallId) break;
						const gap =
							lastMessage !== null && lastMessage !== event.messageId && text
								? "\n\n"
								: "";
						if (lastMessage !== event.messageId) turns += 1;
						lastMessage = event.messageId;
						if (limits?.turns !== undefined && turns > limits.turns) {
							stop.abort();
						}
						text += gap + event.delta;
						yield { type: "text", delta: gap + event.delta };
						break;
					}
					case "tool-end": {
						const line = ports.activityOf(
							event.name,
							event.input,
							cwd,
							input.describeTool,
						);
						if (line && line !== lastActivity) {
							lastActivity = line;
							yield { type: "activity", text: line };
						}
						break;
					}
					case "report":
						report = {
							summary: event.summary,
							...(event.data !== undefined ? { data: event.data } : {}),
						};
						break;
					case "usage":
						live = usageOf(ports.costOf(event.usage, model), event.usage);
						yield { type: "usage", usage: live };
						if (
							limits?.usd !== undefined &&
							live.costUsd !== undefined &&
							live.costUsd > limits.usd
						) {
							stop.abort();
						}
						break;
					case "finished":
						if (event.usage) {
							yield {
								type: "usage",
								usage: settleUsage(
									live,
									usageOf(ports.costOf(event.usage, model), event.usage),
								),
							};
						}
						if (event.limit && !report) {
							yield endAtLimit(sessionId);
							return;
						}
						yield {
							type: "end",
							sessionId: sessionId ?? "",
							report,
							text,
						};
						return;
					case "error":
						yield stop.signal.aborted
							? endAtLimit(sessionId)
							: {
									type: "error",
									message: sessionErrorMessage(
										input.signal.aborted ? "aborted" : event.kind,
										event.message,
										event.resetAt,
									),
									sessionId,
								};
						return;
					default:
						break;
				}
			}
			yield {
				type: "error",
				message: "The agent stopped without an answer.",
				sessionId,
			};
		} catch (error) {
			yield stop.signal.aborted
				? endAtLimit(sessionId)
				: {
						type: "error",
						message: input.signal.aborted
							? "Stopped."
							: error instanceof Error && error.message
								? error.message
								: "The agent stopped with an error.",
						sessionId,
					};
		}
	};
