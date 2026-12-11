import { type CustomAgent, customHarnessName } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import type { AcpPermissionMode } from "@tanstack/ai-acp";
import {
	type AgentHarness,
	type AgentSessionInput,
	type Effort,
	type PermissionMode,
	shellQuoteAlways,
} from "../../port";
import {
	type AdapterSetup,
	type HarnessProfile,
	type HarnessSpec,
	harnessSession,
	readOnlyInput,
	type SdkSignals,
} from "../../session";
import { harnessFacts } from "../facts";
import {
	ACP_DEFAULT_MODEL,
	ACP_FACTS,
	type AcpAgentName,
} from "../facts-table";
import { piAcpCommand, piReadOnly } from "./pi";
import { type SessionConfig, withSessionConfig } from "./session-config";

export type AcpAgent = {
	label: string;
	args: (session: { model?: string; effort?: Effort }) => string[];
	model?: "flag" | "session";
	mcp?: boolean;
	launch?: (
		executable: string,
		options?: Pick<AcpHarnessOptions, "piAcp">,
	) => {
		argv: string[];
		env: Record<string, string>;
	};
	readOnly?: (
		executable: string,
	) => Promise<{ executable: string; cleanup: () => Promise<void> }>;
	nestedToolCalls?: HarnessProfile["nestedToolCalls"];
};

const modelFlag = (model: string | undefined) =>
	model ? ["--model", model] : [];

export const ACP_AGENTS: Record<AcpAgentName, AcpAgent> = {
	copilot: {
		label: ACP_FACTS.copilot.label,
		args: ({ model, effort }) => [
			"--acp",
			"--stdio",
			...modelFlag(model),
			...(effort ? ["--effort", effort] : []),
		],
	},
	gemini: {
		label: ACP_FACTS.gemini.label,
		args: ({ model }) => ["--acp", ...modelFlag(model)],
	},
	cursor: {
		label: ACP_FACTS.cursor.label,
		args: ({ model }) => [...modelFlag(model), "acp"],
	},
	pi: {
		label: ACP_FACTS.pi.label,
		args: () => [],
		model: "session",
		mcp: false,
		launch: (pi, options) => ({
			argv: options?.piAcp ?? piAcpCommand(),
			env: { PI_ACP_PI_COMMAND: pi },
		}),
		readOnly: piReadOnly,
	},
};

export function acpPermission(mode: PermissionMode): AcpPermissionMode {
	switch (mode) {
		case "bypassPermissions":
		case "auto":
			return "bypassPermissions";
		case "acceptEdits":
			return "acceptEdits";
		default:
			return "default";
	}
}

export type AcpHarnessOptions = {
	executable: string;
	env?: Record<string, string> | (() => Promise<Record<string, string>>);
	abortGraceMs?: number;
	piAcp?: string[];
};

export function observeAcpEvent(
	signals: SdkSignals,
	raw: unknown,
	session: { resumed: boolean },
): SdkSignals {
	const event = raw as {
		kind?: string;
		update?: {
			sessionUpdate?: string;
			content?: { text?: unknown };
			cost?: { amount?: unknown; currency?: unknown } | null;
		};
	} | null;
	if (event?.kind !== "update") return signals;
	const update = event.update;
	if (update?.sessionUpdate === "usage_update") {
		const amount = update.cost?.amount;
		if (
			session.resumed ||
			update.cost?.currency !== "USD" ||
			typeof amount !== "number" ||
			!Number.isFinite(amount)
		) {
			return signals;
		}
		const usage = { inputTokens: 0, outputTokens: 0, costUsd: amount };
		return { ...signals, liveUsage: usage, resultUsage: usage };
	}
	const text = messageText(raw);
	if (text === undefined || !text.trimStart().startsWith("Error:")) {
		return signals;
	}
	return { ...signals, resultError: text.trim() };
}

function messageText(raw: unknown): string | undefined {
	const event = raw as {
		kind?: string;
		update?: { sessionUpdate?: string; content?: { text?: unknown } };
	} | null;
	const text = event?.update?.content?.text;
	return event?.kind === "update" &&
		event.update?.sessionUpdate === "agent_message_chunk" &&
		typeof text === "string"
		? text
		: undefined;
}

export function observeAcpTextEvent(
	signals: SdkSignals,
	raw: unknown,
	session: { resumed: boolean },
): SdkSignals {
	const next = observeAcpEvent(signals, raw, session);
	const text = messageText(raw);
	return text === undefined
		? next
		: { ...next, resultText: (next.resultText ?? "") + text };
}

const acpPlanEvent = (name: string) => `${name}.plan`;

export function acpSpec(name: string, agent: AcpAgent): HarnessSpec {
	const mcp = agent.mcp !== false;
	return {
		profile: {
			label: agent.label,
			sessionEvent: `${name}.session-id`,
			planEvent: acpPlanEvent(name),
			createObserver: (session) => (signals, raw) =>
				(mcp ? observeAcpEvent : observeAcpTextEvent)(signals, raw, session),
			...(agent.nestedToolCalls
				? { nestedToolCalls: agent.nestedToolCalls }
				: {}),
		},
		report: mcp ? "tool" : "text",
		mcpAsSkills: mcp,
		resumeIsSilent: true,
	};
}

async function acpAdapter(
	name: string,
	agent: AcpAgent,
	input: AgentSessionInput,
	options: AcpHarnessOptions,
): Promise<AdapterSetup> {
	const [{ ndJsonStream }, { acpCompatible, spawnHandleToAcpTransport }] =
		await Promise.all([
			import("@agentclientprotocol/sdk"),
			import("@tanstack/ai-acp"),
		]);
	const servers = Object.keys(input.mcpServers ?? {});
	if (agent.mcp === false && servers.length > 0) {
		throw new Refusal(
			"invalid",
			`${agent.label} cannot use connections yet. Remove ${servers.join(", ")} from the node, or run it on another harness.`,
		);
	}
	const model = input.model !== ACP_DEFAULT_MODEL ? input.model : undefined;
	const bySession = agent.model === "session";
	const ownEnv =
		typeof options.env === "function" ? await options.env() : options.env;
	const readOnly =
		input.readOnly && agent.readOnly
			? await agent.readOnly(options.executable)
			: undefined;
	const executable = readOnly?.executable ?? options.executable;
	let launch: { argv: string[]; env: Record<string, string> };
	try {
		launch = agent.launch?.(executable, options) ?? {
			argv: [executable],
			env: {},
		};
	} catch (error) {
		await readOnly?.cleanup();
		throw error;
	}
	const env = { ...launch.env, ...ownEnv };
	const command = [
		...launch.argv,
		...agent.args(
			bySession
				? {}
				: {
						...(model ? { model } : {}),
						...(input.effort ? { effort: input.effort } : {}),
					},
		),
	]
		.map(shellQuoteAlways)
		.join(" ");
	const config: SessionConfig = bySession
		? {
				...(model ? { model } : {}),
				...(input.effort ? { effort: input.effort } : {}),
			}
		: {};
	const adapter = acpCompatible({
		name,
		...(config.model || config.effort
			? {
					openTransport: async (ctx) => {
						const bytes = spawnHandleToAcpTransport(
							await ctx.sandbox.process.spawn(command, {
								cwd: ctx.cwd,
								...(ctx.env ? { env: ctx.env } : {}),
								...(ctx.signal ? { signal: ctx.signal } : {}),
							}),
						);
						return {
							kind: "stream" as const,
							stream: withSessionConfig(
								ndJsonStream(bytes.writable, bytes.readable),
								config,
								agent.label,
							),
							dispose: bytes.kill,
							stderrTail: bytes.stderrTail,
						};
					},
				}
			: { command: () => command }),
		authMode: "host",
		permissionMode: acpPermission(input.permissionMode),
		refusalMessage: `${agent.label} refused the request.`,
		planEventName: acpPlanEvent(name),
		...(Object.keys(env).length > 0 ? { env } : {}),
	})(input.model);
	return { adapter, ...(readOnly ? { cleanup: readOnly.cleanup } : {}) };
}

export function acpHarness(
	name: AcpAgentName,
	options: AcpHarnessOptions,
): AgentHarness {
	return {
		...acpAgentHarness(name, ACP_AGENTS[name], options),
		...harnessFacts(name),
	};
}

export function acpAgentHarness(
	name: AgentHarness["name"],
	agent: AcpAgent,
	options: AcpHarnessOptions,
): AgentHarness {
	return {
		name,
		label: agent.label,
		takeOverCommand: () => null,
		run: (raw) => {
			const input = readOnlyInput(raw);
			return harnessSession({
				input,
				spec: acpSpec(name, agent),
				adapter: () => acpAdapter(name, agent, input, options),
				...(options.abortGraceMs !== undefined
					? { abortGraceMs: options.abortGraceMs }
					: {}),
			});
		},
	};
}

export function customAcpHarness(
	agent: Pick<CustomAgent, "slug" | "label" | "command" | "args">,
	options: Omit<AcpHarnessOptions, "executable"> = {},
): AgentHarness {
	return acpAgentHarness(
		customHarnessName(agent.slug),
		{ label: agent.label, args: () => [...agent.args], model: "session" },
		{ ...options, executable: agent.command },
	);
}
