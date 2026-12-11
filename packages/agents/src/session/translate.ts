import { isRecord } from "@nightshift/flows";
import type {
	AgentErrorKind,
	AgentEvent,
	AgentSessionInput,
	AgentUsage,
} from "../port";
import {
	type AgUiChunk,
	isErrorResult,
	toolInput,
	toolName,
	usageFromChunk,
} from "./ag-ui-chunk";
import {
	errorEvent,
	failureKind,
	PROCESS_EXIT,
	parseLegacyResetAt,
	thrownText,
	thrownWords,
} from "./failure";
import type { HarnessProfile, SdkSignals } from "./harness-profile";
import { asString } from "./raw-value";
import { isReportTool, reportRules, type StepReport } from "./step-report";
import {
	isRefusedReport,
	parseStepReport,
	parseTextReport,
} from "./step-report-parse";

export type FinishInput = {
	aborted: boolean;
	thrown?: unknown;
};

function sameUsage(a: AgentUsage | undefined, b: AgentUsage): boolean {
	return (
		a !== undefined &&
		a.inputTokens === b.inputTokens &&
		a.outputTokens === b.outputTokens &&
		a.cacheReadTokens === b.cacheReadTokens &&
		a.cacheWriteTokens === b.cacheWriteTokens &&
		a.cacheWrite1hTokens === b.cacheWrite1hTokens &&
		a.costUsd === b.costUsd
	);
}

export const TODO_LIST = "todo_list";

const PLAN_CALL_ID = "plan";

const INTERRUPTED_RESULT = JSON.stringify({ status: "interrupted" });

export type Translator = {
	push(chunk: unknown): AgentEvent[];
	observeSdk(message: unknown): void;
	drain(): AgentEvent[];
	whenQueued(): Promise<void>;
	finish(input: FinishInput): AgentEvent[];
	settled(): boolean;
};

export function createTranslator(options: {
	fallbackSessionId: string;
	stepReport?: AgentSessionInput["stepReport"];
	profile: HarnessProfile;
	knownSessionId?: string;
	resumed?: boolean;
}): Translator {
	const rules = reportRules(options.stepReport);
	const profile = options.profile;
	const observe = profile.createObserver({ resumed: options.resumed === true });
	const readEvents = profile.createEventReader?.();
	const queued: AgentEvent[] = [];
	const waiting: (() => void)[] = [];
	let sessionEmitted = false;
	let finished = false;
	const pending: AgentEvent[] = [];
	let signals: SdkSignals = {};
	let runFinished: { usage?: AgentUsage } | undefined;
	let runError: string | undefined;
	let liveSent: AgentUsage | undefined;
	const toolNames = new Map<string, string>();
	const heldEnds = new Map<string, Extract<AgentEvent, { type: "tool-end" }>>();
	const rawInput = (toolCallId: string, fallback: unknown): unknown =>
		signals.toolInputs?.[toolCallId] ?? fallback;
	const reportCalls = new Map<
		string,
		{ name: string; input?: unknown; report?: StepReport }
	>();
	const isReportCall = (toolCallId: string, name: string | undefined) =>
		rules !== undefined &&
		(reportCalls.has(toolCallId) || isReportTool(name, profile.reportToolId));
	let lastPlan: string | undefined;

	function plan(value: unknown): AgentEvent[] {
		const entries =
			isRecord(value) && Array.isArray(value.entries) ? value.entries : [];
		const items = { items: entries };
		const content = JSON.stringify(items);
		if (content === lastPlan) return [];
		const start: AgentEvent[] =
			lastPlan === undefined
				? [{ type: "tool-start", toolCallId: PLAN_CALL_ID, name: TODO_LIST }]
				: [];
		lastPlan = content;
		return [
			...start,
			{
				type: "tool-end",
				toolCallId: PLAN_CALL_ID,
				name: TODO_LIST,
				input: items,
			},
			{ type: "tool-result", toolCallId: PLAN_CALL_ID, content },
		];
	}

	function emit(events: AgentEvent[]): AgentEvent[] {
		if (sessionEmitted) return events;
		pending.push(...events);
		return [];
	}

	function translate(chunk: AgUiChunk): AgentEvent[] {
		switch (chunk.type) {
			case "CUSTOM": {
				if (
					profile.planEvent !== undefined &&
					chunk.name === profile.planEvent
				) {
					return emit(plan(chunk.value));
				}
				if (chunk.name !== profile.sessionEvent || sessionEmitted) return [];
				const value = isRecord(chunk.value) ? chunk.value : {};
				const sessionId = asString(value.sessionId);
				if (!sessionId) return [];
				sessionEmitted = true;
				const model = asString(value.model);
				return [
					{ type: "session", sessionId, ...(model ? { model } : {}) },
					...pending.splice(0),
				];
			}
			case "TEXT_MESSAGE_CONTENT": {
				const delta = asString(chunk.delta);
				const messageId = asString(chunk.messageId);
				if (!delta || !messageId) return [];
				if (signals.hiddenTextIds?.has(messageId)) return [];
				return emit([{ type: "text", messageId, delta }]);
			}
			case "REASONING_MESSAGE_CONTENT": {
				const delta = asString(chunk.delta);
				const messageId = asString(chunk.messageId);
				if (!delta || !messageId) return [];
				return emit([{ type: "thinking", messageId, delta }]);
			}
			case "TOOL_CALL_START": {
				const toolCallId = asString(chunk.toolCallId);
				if (!toolCallId) return [];
				const name = toolName(chunk) ?? "unknown";
				if (isReportCall(toolCallId, name)) {
					reportCalls.set(toolCallId, { name });
					return [];
				}
				toolNames.set(toolCallId, name);
				return emit([{ type: "tool-start", toolCallId, name }]);
			}
			case "TOOL_CALL_END": {
				const toolCallId = asString(chunk.toolCallId);
				if (!toolCallId) return [];
				if (isReportCall(toolCallId, toolName(chunk))) {
					const input = toolInput(chunk);
					reportCalls.set(toolCallId, {
						name:
							reportCalls.get(toolCallId)?.name ?? toolName(chunk) ?? "unknown",
						input,
						report: parseStepReport(input, rules),
					});
					return [];
				}
				const end: Extract<AgentEvent, { type: "tool-end" }> = {
					type: "tool-end",
					toolCallId,
					name: toolName(chunk) ?? toolNames.get(toolCallId) ?? "unknown",
					input: rawInput(toolCallId, toolInput(chunk)),
				};
				if (profile.toolInputFromSignals) {
					heldEnds.set(toolCallId, end);
					return [];
				}
				return emit([end]);
			}
			case "TOOL_CALL_RESULT": {
				const toolCallId = asString(chunk.toolCallId);
				if (!toolCallId) return [];
				const content = chunk.content;
				const failed = isErrorResult(chunk);
				const call = reportCalls.get(toolCallId);
				if (call) {
					reportCalls.delete(toolCallId);
					if (profile.toolInputFromSignals) {
						call.input = rawInput(toolCallId, call.input);
						call.report = parseStepReport(call.input, rules);
					}
					if (call.report && !failed) {
						if (content === INTERRUPTED_RESULT) return [];
						return emit([{ type: "report", ...call.report }]);
					}
					const text =
						typeof content === "string"
							? content
							: JSON.stringify(content ?? "");
					const counted =
						call.report && !isRefusedReport(text) ? call.report : undefined;
					return emit([
						{ type: "tool-start", toolCallId, name: call.name },
						{
							type: "tool-end",
							toolCallId,
							name: call.name,
							input: call.input,
						},
						{
							type: "tool-result",
							toolCallId,
							content: text,
							...(failed ? { isError: true as const } : {}),
						},
						...(counted ? [{ type: "report" as const, ...counted }] : []),
					]);
				}
				const held = heldEnds.get(toolCallId);
				heldEnds.delete(toolCallId);
				const nested = rules
					? (profile.nestedToolCalls?.(content) ?? []).flatMap((call) => {
							if (call.failed || !isReportTool(call.name)) return [];
							const report = parseStepReport(call.input, rules);
							return report ? [{ type: "report" as const, ...report }] : [];
						})
					: [];
				return emit([
					...(held
						? [{ ...held, input: rawInput(toolCallId, held.input) }]
						: []),
					{
						type: "tool-result",
						toolCallId,
						content:
							typeof content === "string"
								? content
								: JSON.stringify(content ?? ""),
						...(failed ? { isError: true as const } : {}),
					},
					...nested,
				]);
			}
			case "RUN_FINISHED": {
				const usage = usageFromChunk(chunk);
				runFinished = usage ? { usage } : {};
				return [];
			}
			case "RUN_ERROR": {
				const error = isRecord(chunk.error) ? chunk.error : undefined;
				runError ??=
					asString(chunk.message) ??
					asString(error?.message) ??
					`${profile.label} run failed`;
				return [];
			}
			default:
				return [];
		}
	}

	function terminal({ aborted, thrown }: FinishInput): AgentEvent {
		if (aborted) return errorEvent("aborted", "The session was aborted");

		if (signals.limit) {
			const usage = finishedUsage(runFinished?.usage, signals.resultUsage);
			return {
				type: "finished",
				...(usage ? { usage } : {}),
				limit: signals.limit,
			};
		}

		const crash =
			runError !== undefined && PROCESS_EXIT.test(runError)
				? new Error(runError)
				: undefined;
		const reported = signals.resultError ?? (crash ? undefined : runError);
		const raised = thrown ?? crash;
		const failure =
			reported ??
			(raised !== undefined ? thrownText(raised, profile.label) : undefined);
		const shown = (kind: AgentErrorKind) =>
			reported ?? thrownWords(raised, profile.label, kind);

		if (signals.usageLimit) {
			const { message, resetAt } = signals.usageLimit;
			return errorEvent(
				"usage-limit",
				message,
				resetAt ?? signals.rejectedResetAt,
			);
		}
		if (failure !== undefined) {
			const kind = failureKind(failure);
			if (signals.rejectedResetAt !== undefined || kind === "usage-limit") {
				return errorEvent(
					"usage-limit",
					shown("usage-limit"),
					parseLegacyResetAt(failure) ?? signals.rejectedResetAt,
				);
			}
			if (kind === "network" || signals.networkError !== undefined) {
				return errorEvent("network", shown("network"));
			}
			return errorEvent("harness", shown("harness"));
		}
		if (runFinished || signals.done) {
			const usage = finishedUsage(runFinished?.usage, signals.resultUsage);
			return { type: "finished", ...(usage ? { usage } : {}) };
		}
		if (signals.networkError !== undefined) {
			return errorEvent("network", signals.networkError);
		}
		return errorEvent("harness", `${profile.label} ended without a result`);
	}

	function finishedUsage(
		chunk: AgentUsage | undefined,
		raw: AgentUsage | undefined,
	): AgentUsage | undefined {
		const usage = profile.usageFromSignals ? (raw ?? chunk) : (chunk ?? raw);
		if (!usage || usage.costUsd !== undefined || raw?.costUsd === undefined) {
			return usage;
		}
		return { ...usage, costUsd: raw.costUsd };
	}

	function liveUsage(): AgentEvent[] {
		const usage = signals.liveUsage;
		if (!sessionEmitted || !usage || sameUsage(liveSent, usage)) return [];
		liveSent = usage;
		return [{ type: "usage", usage }];
	}

	function startKnownSession(): AgentEvent[] {
		if (sessionEmitted || options.knownSessionId === undefined) return [];
		sessionEmitted = true;
		return [
			{ type: "session", sessionId: options.knownSessionId },
			...pending.splice(0),
		];
	}

	return {
		push(chunk) {
			if (finished || !isRecord(chunk) || typeof chunk.type !== "string") {
				return [];
			}
			return [
				...startKnownSession(),
				...queued.splice(0),
				...translate(chunk as AgUiChunk),
				...liveUsage(),
			];
		},
		observeSdk(message) {
			signals = observe(signals, message);
			if (finished || !readEvents) return;
			queued.push(...emit(readEvents(message)));
			if (queued.length > 0) for (const resolve of waiting.splice(0)) resolve();
		},
		drain() {
			return queued.splice(0);
		},
		whenQueued() {
			if (queued.length > 0) return Promise.resolve();
			return new Promise((resolve) => waiting.push(resolve));
		},
		finish(input) {
			if (finished) return [];
			finished = true;
			const head: AgentEvent[] = sessionEmitted
				? []
				: [
						{
							type: "session",
							sessionId: options.knownSessionId ?? options.fallbackSessionId,
						},
						...pending.splice(0),
					];
			sessionEmitted = true;
			const ends = [...heldEnds.values()].map((end) => ({
				...end,
				input: rawInput(end.toolCallId, end.input),
			}));
			heldEnds.clear();
			const textReport =
				rules && !input.aborted && signals.resultText
					? parseTextReport(signals.resultText, rules)
					: undefined;
			return [
				...head,
				...queued.splice(0),
				...ends,
				...(textReport ? [{ type: "report" as const, ...textReport }] : []),
				terminal(input),
			];
		},
		settled() {
			return signals.done === true;
		},
	};
}
