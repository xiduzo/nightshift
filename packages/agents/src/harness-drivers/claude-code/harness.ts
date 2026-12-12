import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AnyTextAdapter } from "@tanstack/ai";
import type {
	ClaudeCodeSettingSource,
	ClaudeCodeTextConfig,
} from "@tanstack/ai-claude-code";
import type {
	AgentHarness,
	AgentSessionInput,
	Effort,
	McpServerConfig,
	PermissionMode,
} from "../../port";
import {
	type AdapterSetup,
	type HarnessSpec,
	harnessSession,
	OTLP_HEADER_VARIABLES,
	readOnlyInput,
	type SessionReport,
} from "../../session";
import { harnessFacts } from "../facts";
import { BRIDGED_MCP_SERVER_NAME, CLAUDE_CODE_PROFILE } from "./profile";
import { projectMcpServers } from "./project-servers";
import {
	claudeKeepsOtelFromCommands,
	claudeKnowsThinkingDisplay,
} from "./version";

export type ClaudeCodeProcessOptions = {
	claudeExecutable?: string;
	env?: Record<string, string>;
	abortGraceMs?: number;
};

export type ClaudeCodeHarnessOptions = ClaudeCodeProcessOptions & {
	allowedTools?: string[];
	disallowedTools?: string[];
	settingSources?: ClaudeCodeSettingSource[];
};

type ClaudeCodeConfig = Omit<ClaudeCodeTextConfig, "permissionMode"> & {
	permissionMode?: PermissionMode;
};

type ClaudeCodeText = {
	text(model: string, config?: ClaudeCodeConfig): AnyTextAdapter;
};

async function claudeCodeText(): Promise<ClaudeCodeText> {
	const { claudeCodeText: text } = await import("@tanstack/ai-claude-code");
	return { text };
}

export function effortEnv(
	model: string,
	effort: Effort | undefined,
	knowsReasoning: (model: string) => boolean,
): Record<string, string> {
	if (effort === undefined || knowsReasoning(model)) return {};
	return { CLAUDE_CODE_EFFORT_LEVEL: effort };
}

const KNOWN_REASONING_MODELS = new Set([
	"claude-opus-4-8",
	"claude-opus-4-7",
	"claude-opus-4-6",
	"claude-sonnet-4-6",
	"claude-haiku-4-5",
	"opus",
	"sonnet",
	"haiku",
]);

export function claudeCommand(
	executable: string | undefined,
	mcpConfigPath?: string,
	maxBudgetUsd?: number,
	showThinking = false,
): string {
	return [
		executable ?? "claude",
		...(showThinking ? ["--thinking-display", "summarized"] : []),
		...(mcpConfigPath !== undefined ? ["--mcp-config", mcpConfigPath] : []),
		"--strict-mcp-config",
		...(maxBudgetUsd !== undefined
			? ["--max-budget-usd", budgetArg(maxBudgetUsd)]
			: []),
	].join(" ");
}

function budgetArg(usd: number): string {
	return Math.max(0.01, Math.floor(usd * 100) / 100).toFixed(2);
}

export const READ_ONLY_DISALLOWED = [
	"Bash",
	"Edit",
	"MultiEdit",
	"NotebookEdit",
	"Write",
	"Task",
	"Agent",
	"WebFetch",
	"WebSearch",
] as const;

export function claudeDisallowedTools(
	input: Pick<AgentSessionInput, "readOnly">,
	own: string[] | undefined,
): string[] | undefined {
	if (!input.readOnly) return own;
	return [...new Set([...(own ?? []), ...READ_ONLY_DISALLOWED])];
}

export function claudeMcpConfig(
	servers: Record<string, McpServerConfig>,
	ofProject: Record<string, unknown> = {},
): string {
	const { [BRIDGED_MCP_SERVER_NAME]: _bridge, ...mcpServers } = ofProject;
	for (const [name, server] of Object.entries(servers)) {
		mcpServers[name] =
			"url" in server
				? { type: "http", url: server.url, headers: server.headers }
				: {
						type: "stdio",
						command: server.command,
						args: server.args,
						env: server.env,
					};
	}
	return JSON.stringify({ mcpServers });
}

async function writeMcpConfig(
	servers: Record<string, McpServerConfig> = {},
	ofProject: Record<string, unknown> = {},
): Promise<{ path?: string; cleanup: () => Promise<void> }> {
	if (Object.keys({ ...ofProject, ...servers }).length === 0) {
		return { cleanup: async () => {} };
	}
	const dir = await mkdtemp(join(tmpdir(), "nightshift-mcp-"));
	const path = join(dir, "mcp.json");
	const cleanup = () => rm(dir, { recursive: true, force: true });
	if (/\s/.test(path)) {
		await cleanup();
		throw new Error(`The temp directory has a space in its path: ${path}`);
	}
	await writeFile(path, claudeMcpConfig(servers, ofProject), { mode: 0o600 });
	return { path, cleanup };
}

export function cliAllowRules(
	input: Pick<AgentSessionInput, "clis" | "permissionMode">,
): string[] {
	if (input.permissionMode === "plan") return [];
	return (input.clis ?? []).map((name) => `Bash(${name}:*)`);
}

export function claudeAllowedTools(
	input: Pick<AgentSessionInput, "clis" | "permissionMode" | "mcpServers">,
	reportAllowed: string[] | undefined,
): string[] | undefined {
	const extraAllowed = [
		...cliAllowRules(input),
		...Object.keys(input.mcpServers ?? {}).map((name) => `mcp__${name}`),
	];
	return extraAllowed.length > 0
		? [...new Set([...(reportAllowed ?? []), ...extraAllowed])]
		: reportAllowed;
}

export const CLAUDE_CODE_SPEC: HarnessSpec = {
	profile: CLAUDE_CODE_PROFILE,
	report: "by-mode",
	reasoning: (_model, effort) => effort,
	scrubEnv: ["ANTHROPIC_API_KEY"],
	shellEnvFile: "CLAUDE_ENV_FILE",
};

async function claudeCodeAdapter(
	input: AgentSessionInput,
	options: ClaudeCodeHarnessOptions,
	report: SessionReport,
): Promise<AdapterSetup> {
	const claude = await claudeCodeText();
	const executable = options.claudeExecutable ?? "claude";
	const showThinking = await claudeKnowsThinkingDisplay(executable);
	const keepsOtel = await claudeKeepsOtelFromCommands(executable);
	const mcp = await writeMcpConfig(
		input.mcpServers,
		input.readOnly ? {} : await projectMcpServers(input.cwd),
	);
	const allowedTools = claudeAllowedTools(input, report.allowedTools);
	const disallowedTools = claudeDisallowedTools(input, options.disallowedTools);
	const adapter = claude.text(input.model, {
		authMode: "host",
		permissionMode: input.permissionMode,
		settingSources: options.settingSources ?? ["user", "project", "local"],
		emitDiff: false,
		...(allowedTools ? { allowedTools } : {}),
		...(disallowedTools ? { disallowedTools } : {}),
		...(input.addDirs && input.addDirs.length > 0
			? { addDirs: input.addDirs }
			: {}),
		claudeExecutable: claudeCommand(
			executable,
			mcp.path,
			input.maxBudgetUsd,
			showThinking,
		),
		...(input.maxTurns !== undefined ? { maxTurns: input.maxTurns } : {}),
		env: {
			...effortEnv(input.model, input.effort, (model) =>
				KNOWN_REASONING_MODELS.has(model),
			),
			CLAUDE_CODE_FORWARD_SUBAGENT_TEXT: "1",
			...options.env,
		},
	});
	return {
		adapter,
		cleanup: mcp.cleanup,
		...(keepsOtel ? {} : { withoutEnv: OTLP_HEADER_VARIABLES }),
	};
}

export function claudeCodeHarness(
	options: ClaudeCodeHarnessOptions = {},
): AgentHarness {
	return {
		name: "claude-code",
		...harnessFacts("claude-code"),
		run: (raw) => {
			const input = readOnlyInput(raw);
			return harnessSession({
				input,
				spec: CLAUDE_CODE_SPEC,
				adapter: (report) => claudeCodeAdapter(input, options, report),
				...(options.allowedTools ? { allowedTools: options.allowedTools } : {}),
				...(options.abortGraceMs !== undefined
					? { abortGraceMs: options.abortGraceMs }
					: {}),
			});
		},
	};
}
