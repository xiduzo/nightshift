import { isRecord } from "@nightshift/flows";
import type {
	AgentEvent,
	AgentHarness,
	AgentSessionInput,
	Effort,
	McpServerConfig,
	PermissionMode,
} from "../../port";
import { shellQuoteAlways } from "../../port";
import {
	type AdapterSetup,
	failureKind,
	type HarnessProfile,
	type HarnessSpec,
	harnessSession,
	OTLP_HEADER_VARIABLES,
	readOnlyInput,
	type SdkSignals,
	TODO_LIST,
} from "../../session";
import { harnessFacts } from "../facts";
import { CODEX_ADAPTER } from "./record";

export type CodexHarnessOptions = {
	codexExecutable?: string;
	env?: Record<string, string>;
	additionalDirectories?: string[];
	config?: Record<string, string>;
	abortGraceMs?: number;
};

export const CODEX_SESSION_EVENT = "codex.session-id";

export type CodexPolicy = {
	sandboxMode: "read-only" | "workspace-write" | "danger-full-access";
	approvalPolicy: "never";
	networkAccessEnabled?: boolean;
};

export function codexPolicy(mode: PermissionMode): CodexPolicy {
	switch (mode) {
		case "bypassPermissions":
			return { sandboxMode: "danger-full-access", approvalPolicy: "never" };
		case "auto":
			return {
				sandboxMode: "workspace-write",
				approvalPolicy: "never",
				networkAccessEnabled: true,
			};
		case "acceptEdits":
			return {
				sandboxMode: "workspace-write",
				approvalPolicy: "never",
				networkAccessEnabled: false,
			};
		default:
			return { sandboxMode: "read-only", approvalPolicy: "never" };
	}
}

function tomlKey(key: string): string {
	return /^[A-Za-z0-9_-]+$/.test(key) ? key : JSON.stringify(key);
}

const tomlString = (value: string) => JSON.stringify(value);

function tomlTable(entries: Record<string, string>): string {
	const pairs = Object.entries(entries).map(
		([key, value]) => `${tomlKey(key)} = ${tomlString(value)}`,
	);
	return pairs.length > 0 ? `{ ${pairs.join(", ")} }` : "{}";
}

export function codexMcpConfig(
	servers: Record<string, McpServerConfig>,
): Record<string, string> {
	const config: Record<string, string> = {};
	for (const [name, server] of Object.entries(servers)) {
		const prefix = `mcp_servers.${tomlKey(name)}`;
		if ("url" in server) {
			config[`${prefix}.url`] = tomlString(server.url);
			if (Object.keys(server.headers).length > 0) {
				config[`${prefix}.http_headers`] = tomlTable(server.headers);
			}
		} else {
			config[`${prefix}.command`] = tomlString(server.command);
			config[`${prefix}.args`] =
				`[${server.args.map((arg) => tomlString(arg)).join(", ")}]`;
			if (Object.keys(server.env).length > 0) {
				config[`${prefix}.env`] = tomlTable(server.env);
			}
		}
	}
	return config;
}

export function codexEffort(effort: Effort): string {
	return effort === "max" ? "xhigh" : effort;
}

const KNOWN_MODELS: ReadonlySet<string> = new Set(CODEX_ADAPTER.models);

function todoListOf(
	raw: Record<string, unknown>,
): { id: string; input: { items: unknown[] } } | undefined {
	const item = isRecord(raw.item) ? raw.item : undefined;
	if (item?.type !== TODO_LIST || typeof item.id !== "string") return undefined;
	return {
		id: item.id,
		input: { items: Array.isArray(item.items) ? item.items : [] },
	};
}

export function observeCodexEvent(
	signals: SdkSignals,
	raw: unknown,
): SdkSignals {
	if (!isRecord(raw) || typeof raw.type !== "string") return signals;
	switch (raw.type) {
		case "item.started":
		case "item.updated":
		case "item.completed": {
			const todo = todoListOf(raw);
			if (todo) {
				return {
					...signals,
					toolInputs: { ...signals.toolInputs, [todo.id]: todo.input },
				};
			}
			const item = isRecord(raw.item) ? raw.item : {};
			const text = typeof item.text === "string" ? item.text : undefined;
			if (item.type === "agent_message" && text !== undefined) {
				return { ...signals, resultText: text };
			}
			const message =
				typeof item.message === "string" ? item.message : undefined;
			if (item.type === "error" && message && failureKind(message)) {
				return failureKind(message) === "network"
					? { ...signals, networkError: message }
					: signals;
			}
			return signals;
		}
		case "turn.completed": {
			const usage = isRecord(raw.usage) ? raw.usage : undefined;
			if (!usage) return signals;
			const count = (value: unknown) =>
				typeof value === "number" && Number.isFinite(value) ? value : 0;
			return {
				...signals,
				resultUsage: {
					inputTokens: count(usage.input_tokens),
					outputTokens: count(usage.output_tokens),
					cacheReadTokens: count(usage.cached_input_tokens),
				},
			};
		}
		case "turn.failed": {
			const error = isRecord(raw.error) ? raw.error : {};
			const message =
				typeof error.message === "string" && error.message
					? error.message
					: "Codex turn failed";
			return { ...signals, resultError: message };
		}
		case "error":
			return typeof raw.message === "string" && raw.message
				? { ...signals, resultError: signals.resultError ?? raw.message }
				: signals;
		default:
			return signals;
	}
}

export function createCodexTodoReader(): (raw: unknown) => AgentEvent[] {
	const lists = new Map<string, string>();
	return (raw) => {
		if (!isRecord(raw)) return [];
		const todo = todoListOf(raw);
		if (!todo) return [];
		const list = JSON.stringify(todo.input);
		if (raw.type === "item.started") lists.set(todo.id, list);
		if (raw.type !== "item.updated" || !lists.has(todo.id)) return [];
		if (lists.get(todo.id) === list) return [];
		lists.set(todo.id, list);
		return [
			{
				type: "tool-end",
				toolCallId: todo.id,
				name: TODO_LIST,
				input: todo.input,
			},
		];
	};
}

export const CODEX_PROFILE: HarnessProfile = {
	label: "Codex",
	sessionEvent: CODEX_SESSION_EVENT,
	createObserver: () => observeCodexEvent,
	createEventReader: createCodexTodoReader,
};

export const CODEX_SPEC: HarnessSpec = {
	profile: CODEX_PROFILE,
	report: "tool",
	reasoning: (model, effort) => (KNOWN_MODELS.has(model) ? effort : undefined),
	resumeIsSilent: true,
};

function otelKept(input: AgentSessionInput): Record<string, string> {
	const env = input.env ?? {};
	return OTLP_HEADER_VARIABLES.some((name) => name in env)
		? { "shell_environment_policy.exclude": '["OTEL_*"]' }
		: {};
}

export function codexSetup(
	input: AgentSessionInput,
	options: CodexHarnessOptions = {},
) {
	const ownEffort: Record<string, string> =
		input.effort !== undefined && !KNOWN_MODELS.has(input.model)
			? { model_reasoning_effort: tomlString(codexEffort(input.effort)) }
			: {};
	return {
		policy: codexPolicy(input.permissionMode),
		config: {
			...options.config,
			...input.harnessConfig,
			...otelKept(input),
			...ownEffort,
			...codexMcpConfig(input.mcpServers ?? {}),
		},
	};
}

async function codexAdapter(
	input: AgentSessionInput,
	options: CodexHarnessOptions,
): Promise<AdapterSetup> {
	const { codexText } = await import("@tanstack/ai-codex");
	const setup = codexSetup(input, options);
	const adapter = codexText(input.model, {
		codexExecutable: shellQuoteAlways(options.codexExecutable ?? "codex"),
		sandboxMode: setup.policy.sandboxMode,
		approvalPolicy: setup.policy.approvalPolicy,
		...(setup.policy.networkAccessEnabled !== undefined
			? { networkAccessEnabled: setup.policy.networkAccessEnabled }
			: {}),
		...(options.additionalDirectories
			? { additionalDirectories: options.additionalDirectories }
			: {}),
		...(options.env ? { env: options.env } : {}),
		...(Object.keys(setup.config).length > 0 ? { config: setup.config } : {}),
	});
	return { adapter };
}

export function codexHarness(options: CodexHarnessOptions = {}): AgentHarness {
	return {
		name: "codex",
		...harnessFacts("codex"),
		run: (raw) => {
			const input = readOnlyInput(raw);
			return harnessSession({
				input,
				spec: CODEX_SPEC,
				adapter: () => codexAdapter(input, options),
				...(options.abortGraceMs !== undefined
					? { abortGraceMs: options.abortGraceMs }
					: {}),
			});
		},
	};
}
