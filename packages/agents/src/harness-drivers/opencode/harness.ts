import { isRecord } from "@nightshift/flows";
import { parseInstant, now as timeNow } from "@nightshift/time";
import type {
	AgentEvent,
	AgentHarness,
	AgentSessionInput,
	AgentUsage,
	McpServerConfig,
} from "../../port";
import type { HarnessProfile, SdkSignals } from "../../session";
import {
	type AdapterSetup,
	type HarnessSpec,
	harnessSession,
	readOnlyInput,
} from "../../session";
import { acpAgentHarness } from "../acp";
import { harnessFacts } from "../facts";
import { OPENCODE_ACP_AGENT, opencodeMajor, opencodeRules } from "./acp";
import { adapterPermissionMode, opencodePermission } from "./permissions";
import { mergeConfig, rewriteServe, withSpawnRewrite } from "./serve";

export type OpencodeHarnessOptions = {
	opencodeExecutable?: string;
	env?: Record<string, string>;
	config?: Record<string, unknown>;
	abortGraceMs?: number;
};

export const OPENCODE_SESSION_EVENT = "opencode.session-id";

export function opencodeMcpConfig(
	servers: Record<string, McpServerConfig>,
): Record<string, unknown> {
	const mcp: Record<string, unknown> = {};
	for (const [name, server] of Object.entries(servers)) {
		mcp[name] =
			"url" in server
				? {
						type: "remote",
						url: server.url,
						headers: server.headers,
						enabled: true,
					}
				: {
						type: "local",
						command: [server.command, ...server.args],
						environment: server.env,
						enabled: true,
					};
	}
	return mcp;
}

export function opencodeSessionConfig(
	input: Pick<
		AgentSessionInput,
		"permissionMode" | "mcpServers" | "clis" | "addDirs"
	>,
	extra: Record<string, unknown> = {},
): Record<string, unknown> {
	const servers = input.mcpServers ?? {};
	const names = Object.keys(servers);
	return mergeConfig(extra, {
		autoupdate: false,
		share: "disabled",
		permission: opencodePermission(
			input.permissionMode,
			names,
			input.clis ?? [],
			input.addDirs ?? [],
		),
		...(names.length > 0 ? { mcp: opencodeMcpConfig(servers) } : {}),
	});
}

function num(value: unknown): number {
	return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

function retryAfter(headers: unknown, now: number): number | undefined {
	if (!isRecord(headers)) return undefined;
	const entry = Object.entries(headers).find(
		([key]) => key.toLowerCase() === "retry-after",
	);
	const value = typeof entry?.[1] === "string" ? entry[1] : undefined;
	if (!value) return undefined;
	const seconds = Number(value);
	if (Number.isFinite(seconds)) return now + seconds * 1000;
	const date = parseInstant(value);
	return Number.isNaN(date) ? undefined : date;
}

export function opencodeErrorSignals(
	signals: SdkSignals,
	error: unknown,
	now = timeNow(),
): SdkSignals {
	if (!isRecord(error)) return signals;
	const data = isRecord(error.data) ? error.data : {};
	const name = typeof error.name === "string" ? error.name : "UnknownError";
	const message =
		typeof data.message === "string" && data.message ? data.message : name;
	const status = typeof data.statusCode === "number" ? data.statusCode : 0;
	const next: SdkSignals = { ...signals, resultError: message };
	if (status === 429) {
		const resetAt = retryAfter(data.responseHeaders, now);
		return {
			...next,
			usageLimit: { message, ...(resetAt !== undefined ? { resetAt } : {}) },
		};
	}
	if (status >= 500) return { ...next, networkError: message };
	return next;
}

type Step = { usage: AgentUsage; cost?: number };

function stepOf(info: Record<string, unknown>): Step {
	const tokens = isRecord(info.tokens) ? info.tokens : {};
	const cache = isRecord(tokens.cache) ? tokens.cache : {};
	return {
		usage: {
			inputTokens: num(tokens.input) + num(cache.read) + num(cache.write),
			outputTokens: num(tokens.output) + num(tokens.reasoning),
		},
		...(typeof info.cost === "number" ? { cost: info.cost } : {}),
	};
}

export function createOpencodeObserver(): (
	signals: SdkSignals,
	raw: unknown,
) => SdkSignals {
	const texts = new Map<string, string>();
	const steps = new Map<string, Step>();
	const userMessages = new Set<string>();
	const hiddenTextIds = new Set<string>();
	const toolInputs: Record<string, unknown> = {};

	const withUsage = (signals: SdkSignals): SdkSignals => {
		if (steps.size === 0) return signals;
		let inputTokens = 0;
		let outputTokens = 0;
		let cost: number | undefined;
		for (const step of steps.values()) {
			inputTokens += step.usage.inputTokens;
			outputTokens += step.usage.outputTokens;
			if (step.cost !== undefined) cost = (cost ?? 0) + step.cost;
		}
		const usage: AgentUsage = {
			inputTokens,
			outputTokens,
			...(cost !== undefined ? { costUsd: cost } : {}),
		};
		return { ...signals, resultUsage: usage, liveUsage: usage };
	};

	const message = (signals: SdkSignals, info: unknown): SdkSignals => {
		if (!isRecord(info)) return signals;
		if (info.role === "user" && typeof info.id === "string") {
			userMessages.add(info.id);
			return signals;
		}
		if (info.role !== "assistant") return signals;
		if (typeof info.id === "string") steps.set(info.id, stepOf(info));
		const next = withUsage(signals);
		return info.error === undefined
			? next
			: opencodeErrorSignals(next, info.error);
	};

	const tool = (
		signals: SdkSignals,
		part: Record<string, unknown>,
	): SdkSignals => {
		const state = isRecord(part.state) ? part.state : {};
		const input = state.input;
		if (typeof part.callID !== "string" || !isRecord(input)) return signals;
		if (Object.keys(input).length === 0) return signals;
		toolInputs[part.callID] = input;
		return { ...signals, toolInputs };
	};

	const text = (signals: SdkSignals, id: unknown, value: string) => {
		if (typeof id !== "string") return signals;
		texts.set(id, value);
		return { ...signals, resultText: value };
	};

	return (signals, raw) => {
		if (!isRecord(raw)) return signals;
		if (raw.kind === "done") {
			return { ...message(signals, raw.message), done: true };
		}
		if (raw.kind !== "event" || !isRecord(raw.event)) return signals;
		const { type, properties } = raw.event;
		if (!isRecord(properties)) return signals;
		switch (type) {
			case "message.part.updated": {
				const part = properties.part;
				if (!isRecord(part)) return signals;
				if (part.type === "tool") return tool(signals, part);
				if (part.type !== "text") return signals;
				if (
					typeof part.messageID === "string" &&
					userMessages.has(part.messageID) &&
					typeof part.id === "string"
				) {
					hiddenTextIds.add(part.id);
					return { ...signals, hiddenTextIds };
				}
				const delta =
					typeof properties.delta === "string" ? properties.delta : undefined;
				const full =
					typeof part.text === "string"
						? part.text
						: `${texts.get(String(part.id)) ?? ""}${delta ?? ""}`;
				return text(signals, part.id, full);
			}
			case "message.part.delta": {
				if (properties.field !== "text") return signals;
				if (typeof properties.delta !== "string") return signals;
				const id = properties.partID;
				return text(
					signals,
					id,
					`${texts.get(String(id)) ?? ""}${properties.delta}`,
				);
			}
			case "message.updated":
				return message(signals, properties.info);
			case "session.error":
				return opencodeErrorSignals(signals, properties.error);
			default:
				return signals;
		}
	};
}

export const OPENCODE_PROFILE: HarnessProfile = {
	label: "OpenCode",
	sessionEvent: OPENCODE_SESSION_EVENT,
	createObserver: createOpencodeObserver,
	usageFromSignals: true,
	toolInputFromSignals: true,
};

export const OPENCODE_SPEC: HarnessSpec = {
	profile: OPENCODE_PROFILE,
	report: "tool",
	reasoning: (_model, effort) => effort,
};

async function opencodeAdapter(
	input: AgentSessionInput,
	options: OpencodeHarnessOptions,
): Promise<AdapterSetup> {
	const { opencodeText } = await import("@tanstack/ai-opencode");
	const executable = options.opencodeExecutable ?? "opencode";
	const config = opencodeSessionConfig(input, options.config);
	const adapter = opencodeText(input.model, {
		port: 0,
		hostname: "127.0.0.1",
		permissionMode: adapterPermissionMode(input.permissionMode),
	});
	return {
		adapter,
		wrapProvider: (provider) =>
			withSpawnRewrite(provider, (command, env) =>
				rewriteServe(command, env, {
					executable,
					config,
					...(options.env ? { env: options.env } : {}),
				}),
			),
	};
}

export function opencodeAcpConfig(
	input: Pick<
		AgentSessionInput,
		"permissionMode" | "mcpServers" | "clis" | "addDirs"
	>,
	extra: Record<string, unknown> = {},
): Record<string, unknown> {
	return mergeConfig(extra, {
		update: "disable",
		share: "disabled",
		permissions: opencodeRules(
			opencodePermission(
				input.permissionMode,
				Object.keys(input.mcpServers ?? {}),
				input.clis ?? [],
				input.addDirs ?? [],
			),
		),
	});
}

function opencodeAcpSession(
	input: AgentSessionInput,
	options: OpencodeHarnessOptions,
	executable: string,
): AsyncIterable<AgentEvent> {
	return acpAgentHarness("opencode", OPENCODE_ACP_AGENT, {
		executable,
		env: {
			...options.env,
			OPENCODE_CONFIG_CONTENT: JSON.stringify(
				opencodeAcpConfig(input, options.config),
			),
		},
		...(options.abortGraceMs !== undefined
			? { abortGraceMs: options.abortGraceMs }
			: {}),
	}).run(input);
}

async function* opencodeSession(
	input: AgentSessionInput,
	options: OpencodeHarnessOptions,
): AsyncIterable<AgentEvent> {
	const executable = options.opencodeExecutable ?? "opencode";
	const major = await opencodeMajor(executable);
	if (major !== undefined && major >= 2) {
		yield* opencodeAcpSession(input, options, executable);
		return;
	}
	yield* harnessSession({
		input,
		spec: OPENCODE_SPEC,
		adapter: () => opencodeAdapter(input, options),
		...(options.abortGraceMs !== undefined
			? { abortGraceMs: options.abortGraceMs }
			: {}),
	});
}

export function opencodeHarness(
	options: OpencodeHarnessOptions = {},
): AgentHarness {
	return {
		name: "opencode",
		...harnessFacts("opencode"),
		run: (raw) => opencodeSession(readOnlyInput(raw), options),
	};
}
