import { messageOf } from "@nightshift/refusal";
import { defaultDeciderModel } from "../decider/domain/catalogue";
import { harnessFacts } from "../harness-drivers/facts";
import type {
	AgentErrorKind,
	AgentEvent,
	AgentHarness,
	AgentSessionInput,
	AgentUsage,
	Decider,
	DecisionInput,
	DecisionResult,
	SessionLimit,
	StepReportOutcome,
	ValueInput,
	ValueResult,
} from "../port/types";

export type FakeStep =
	| {
			type: "text";
			text: string;
			chunkSize?: number;
	  }
	| { type: "tool"; name: string; input?: unknown; result?: string }
	| {
			type: "report";
			outcome: StepReportOutcome;
			summary: string;
			data?: unknown;
	  }
	| { type: "thinking"; text: string; chunkSize?: number }
	| { type: "event"; event: AgentEvent }
	| { type: "wait"; ms: number }
	| { type: "usage"; usage: AgentUsage };

export type FakeOutcome =
	| {
			type: "finished";
			usage?: AgentUsage;
			limit?: SessionLimit;
	  }
	| {
			type: "error";
			kind: Exclude<AgentErrorKind, "aborted">;
			message: string;
			resetAt?: number;
	  };

export type FakeScript = {
	steps?: FakeStep[];
	outcome?: FakeOutcome;
	delayMs?: number;
	model?: string;
};

export type FakeScriptSource =
	| FakeScript
	| ((input: AgentSessionInput, call: number) => FakeScript);

export type FakeHarness = AgentHarness & {
	readonly calls: AgentSessionInput[];
};

export const defaultFakeScript: Required<FakeScript> = {
	steps: [
		{ type: "text", text: "Looking at the repository." },
		{
			type: "tool",
			name: "Read",
			input: { file_path: "README.md" },
			result: "# Example",
		},
		{ type: "text", text: "Done." },
	],
	outcome: {
		type: "finished",
		usage: { inputTokens: 100, outputTokens: 20, costUsd: 0.001 },
	},
	delayMs: 5,
	model: "fake-model",
};

export function usageLimitScript(resetAt?: number): FakeScript {
	return {
		steps: [{ type: "text", text: "Starting." }],
		outcome: {
			type: "error",
			kind: "usage-limit",
			message: "You've hit your limit",
			...(resetAt !== undefined ? { resetAt } : {}),
		},
	};
}

export function reportingScript(
	outcome: StepReportOutcome,
	summary = `Fake report: ${outcome}`,
	data?: unknown,
): FakeScript {
	return {
		steps: [
			{ type: "text", text: "Working on it." },
			{
				type: "report",
				outcome,
				summary,
				...(data !== undefined ? { data } : {}),
			},
		],
		outcome: defaultFakeScript.outcome,
	};
}

export function failingScript(message = "Fake harness failure"): FakeScript {
	return {
		steps: [{ type: "text", text: "Starting." }],
		outcome: { type: "error", kind: "harness", message },
	};
}

function pause(ms: number, signal: AbortSignal): Promise<void> {
	return new Promise((resolve) => {
		if (signal.aborted) return resolve();
		const done = () => {
			clearTimeout(timer);
			signal.removeEventListener("abort", done);
			resolve();
		};
		const timer = setTimeout(done, ms);
		signal.addEventListener("abort", done, { once: true });
	});
}

function chunksOf(text: string, size: number): string[] {
	const parts: string[] = [];
	for (let i = 0; i < text.length; i += Math.max(1, size)) {
		parts.push(text.slice(i, i + Math.max(1, size)));
	}
	return parts;
}

export function fakeHarness(script: FakeScriptSource = {}): FakeHarness {
	const calls: AgentSessionInput[] = [];
	let sessions = 0;
	let ids = 0;

	async function* run(input: AgentSessionInput): AsyncGenerator<AgentEvent> {
		const call = calls.length;
		calls.push(input);
		const picked = typeof script === "function" ? script(input, call) : script;
		const { steps, outcome, delayMs, model } = {
			...defaultFakeScript,
			...picked,
		};
		const { signal } = input;

		const sessionId = input.resumeSessionId ?? `fake-session-${++sessions}`;
		yield { type: "session", sessionId, model };

		const bridged = (name: string) =>
			input.tools?.find((tool) => tool.name === name)?.execute;
		const answer = async (
			execute: (args: unknown) => unknown,
			args: unknown,
		): Promise<string> => {
			try {
				const out = await execute(args);
				return typeof out === "string" ? out : JSON.stringify(out);
			} catch (error) {
				return `Error: ${messageOf(error)}`;
			}
		};

		const events = function* (): Generator<
			| AgentEvent
			| { wait: number }
			| {
					call: { toolCallId: string; name: string; input: unknown };
			  }
		> {
			for (const step of steps) {
				if (step.type === "wait") {
					yield { wait: step.ms };
				} else if (step.type === "usage") {
					yield { type: "usage", usage: step.usage };
				} else if (step.type === "report") {
					yield {
						type: "report",
						outcome: step.outcome,
						summary: step.summary,
						...(step.data !== undefined ? { data: step.data } : {}),
					};
				} else if (step.type === "event") {
					yield step.event;
				} else if (step.type === "text" || step.type === "thinking") {
					const messageId = `fake-message-${++ids}`;
					for (const delta of chunksOf(step.text, step.chunkSize ?? 8)) {
						yield { type: step.type, messageId, delta };
					}
				} else {
					const toolCallId = `fake-tool-${++ids}`;
					yield { type: "tool-start", toolCallId, name: step.name };
					yield {
						type: "tool-end",
						toolCallId,
						name: step.name,
						input: step.input ?? {},
					};
					if (bridged(step.name)) {
						yield {
							call: { toolCallId, name: step.name, input: step.input ?? {} },
						};
					} else {
						yield {
							type: "tool-result",
							toolCallId,
							content: step.result ?? "",
						};
					}
				}
			}
		};

		for (const event of events()) {
			await pause("wait" in event ? event.wait : delayMs, signal);
			if (signal.aborted) {
				yield {
					type: "error",
					kind: "aborted",
					message: "The session was aborted",
				};
				return;
			}
			if ("call" in event) {
				const execute = bridged(event.call.name);
				yield {
					type: "tool-result",
					toolCallId: event.call.toolCallId,
					content: execute ? await answer(execute, event.call.input) : "",
				};
			} else if (!("wait" in event)) yield event;
		}

		await pause(delayMs, signal);
		if (signal.aborted) {
			yield {
				type: "error",
				kind: "aborted",
				message: "The session was aborted",
			};
			return;
		}
		yield outcome.type === "finished"
			? {
					type: "finished",
					...(outcome.usage ? { usage: outcome.usage } : {}),
					...(outcome.limit ? { limit: outcome.limit } : {}),
				}
			: {
					type: "error",
					kind: outcome.kind,
					message: outcome.message,
					...(outcome.resetAt !== undefined
						? { resetAt: outcome.resetAt }
						: {}),
				};
	}

	return { name: "claude-code", ...harnessFacts("claude-code"), calls, run };
}

export type FakeDecision =
	| { label: string; notes?: string; costUsd?: number | null }
	| DecisionResult;

export type FakeValue =
	| { data: unknown; costUsd?: number | null }
	| ValueResult;

export type FakeDecider = Decider & {
	readonly calls: DecisionInput[];
	readonly valueCalls: ValueInput[];
	value(input: ValueInput): Promise<ValueResult>;
};

export function fakeDecider(
	script:
		| FakeDecision[]
		| ((input: DecisionInput, call: number) => FakeDecision),
	options: {
		delayMs?: number;
		values?: FakeValue[] | ((input: ValueInput, call: number) => FakeValue);
		addresses?: Record<string, string>;
	} = {},
): FakeDecider {
	const calls: DecisionInput[] = [];
	const valueCalls: ValueInput[] = [];
	const delayMs = options.delayMs ?? 5;

	async function decide(input: DecisionInput): Promise<DecisionResult> {
		const call = calls.length;
		calls.push(input);
		const aborted: DecisionResult = {
			kind: "error",
			errorKind: "aborted",
			message: "The decision was aborted",
			costUsd: null,
		};
		if (input.signal.aborted) return aborted;
		await pause(delayMs, input.signal);
		if (input.signal.aborted) return aborted;

		const step =
			typeof script === "function" ? script(input, call) : script[call];
		if (step === undefined) {
			return {
				kind: "error",
				errorKind: "harness",
				message: `The fake decider has no scripted result for call ${call + 1}`,
				costUsd: null,
			};
		}
		if ("kind" in step) return step;
		if (!input.labels.some((label) => label.name === step.label)) {
			return {
				kind: "error",
				errorKind: "harness",
				message: `The scripted label "${step.label}" is not one of the labels`,
				costUsd: null,
			};
		}
		return {
			kind: "decided",
			label: step.label,
			notes: step.notes ?? `Fake decision: ${step.label}`,
			costUsd: step.costUsd === undefined ? 0.0001 : step.costUsd,
		};
	}

	async function value(input: ValueInput): Promise<ValueResult> {
		const call = valueCalls.length;
		valueCalls.push(input);
		const aborted: ValueResult = {
			kind: "error",
			errorKind: "aborted",
			message: "The value was aborted",
			costUsd: null,
		};
		if (input.signal.aborted) return aborted;
		await pause(delayMs, input.signal);
		if (input.signal.aborted) return aborted;

		const values = options.values;
		const step =
			values === undefined
				? undefined
				: typeof values === "function"
					? values(input, call)
					: values[call];
		if (step === undefined) {
			return {
				kind: "error",
				errorKind: "harness",
				message: `The fake decider has no scripted value for call ${call + 1}`,
				costUsd: null,
			};
		}
		if ("kind" in step) return step;
		return {
			kind: "made",
			data: step.data,
			costUsd: step.costUsd === undefined ? 0.0001 : step.costUsd,
		};
	}

	return {
		calls,
		valueCalls,
		defaultModel: defaultDeciderModel,
		decide,
		value,
		checkAddress: async ({ address }) =>
			options.addresses?.[address.baseUrl] ?? null,
	};
}
