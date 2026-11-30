import {
	type AgentHarnessName,
	type HarnessName,
	isCustomHarness,
} from "../../nodes";

export type HarnessCatalogEntry = {
	name: HarnessName;
	label: string;
	initials: string;
	note: string;
	defaultModel: string;
	suggestedModels: readonly string[];
	offMachine: string;
	binSetting: `${string}Bin`;
	tools: boolean;
};

const AGENT_DEFAULT = "default";

export const HARNESS_CATALOG = {
	"claude-code": {
		name: "claude-code",
		label: "Claude Code",
		initials: "CC",
		note: "Uses your Claude login. Model: an alias such as sonnet, or a full model id.",
		defaultModel: "sonnet",
		suggestedModels: ["sonnet", "opus", "haiku"],
		offMachine:
			"Prompts and your project's files go to Anthropic under your Claude login.",
		binSetting: "claudeBin",
		tools: true,
	},
	opencode: {
		name: "opencode",
		label: "OpenCode",
		initials: "OC",
		note: "Model: provider/model.",
		defaultModel: "anthropic/claude-sonnet-4-5",
		suggestedModels: [
			"anthropic/claude-sonnet-4-5",
			"anthropic/claude-opus-4-5",
			"openai/gpt-5.2",
			"openai/gpt-5.1-codex",
			"google/gemini-3-pro-preview",
		],
		offMachine:
			"Prompts and project files go to the model provider set in OpenCode.",
		binSetting: "opencodeBin",
		tools: true,
	},
	codex: {
		name: "codex",
		label: "Codex",
		initials: "CX",
		note: "Not fully tested yet. Uses your Codex login.",
		defaultModel: "gpt-5.3-codex",
		suggestedModels: [
			"gpt-5.3-codex",
			"gpt-5.2-codex",
			"gpt-5.1-codex",
			"gpt-5.1-codex-mini",
			"gpt-5.1",
		],
		offMachine:
			"Prompts and project files go to OpenAI under your Codex login.",
		binSetting: "codexBin",
		tools: true,
	},
	"grok-build": {
		name: "grok-build",
		label: "Grok Build",
		initials: "GB",
		note: "Not fully tested yet. Run grok login once to use your Grok login.",
		defaultModel: "grok-build",
		suggestedModels: ["grok-build", "grok-build-0.1", "composer-2.5"],
		offMachine: "Prompts and project files go to xAI under your Grok login.",
		binSetting: "grokBin",
		tools: false,
	},
	copilot: {
		name: "copilot",
		label: "GitHub Copilot",
		initials: "GC",
		note: "Not fully tested yet. Uses your GitHub login. Model default: the model set in Copilot.",
		defaultModel: AGENT_DEFAULT,
		suggestedModels: [AGENT_DEFAULT],
		offMachine:
			"Prompts and project files go to GitHub Copilot under your GitHub login.",
		binSetting: "copilotBin",
		tools: true,
	},
	gemini: {
		name: "gemini",
		label: "Gemini CLI",
		initials: "GE",
		note: "Not fully tested yet. Uses your Gemini CLI login. Model default: the model set in Gemini CLI.",
		defaultModel: AGENT_DEFAULT,
		suggestedModels: [AGENT_DEFAULT],
		offMachine:
			"Prompts and project files go to Google under your Gemini CLI login.",
		binSetting: "geminiBin",
		tools: true,
	},
	cursor: {
		name: "cursor",
		label: "Cursor",
		initials: "CU",
		note: "Not fully tested yet. Run agent login once to use your Cursor login.",
		defaultModel: AGENT_DEFAULT,
		suggestedModels: [AGENT_DEFAULT],
		offMachine:
			"Prompts and project files go to Cursor under your Cursor login.",
		binSetting: "cursorBin",
		tools: true,
	},
	pi: {
		name: "pi",
		label: "pi",
		initials: "PI",
		note: "Needs pi 0.81 or later. Model: provider/model, for example ollama/qwen3-coder:latest.",
		defaultModel: AGENT_DEFAULT,
		suggestedModels: [AGENT_DEFAULT],
		offMachine:
			"Prompts and project files go to the model provider set in pi. With a local model, they stay on this computer.",
		binSetting: "piBin",
		tools: false,
	},
} as const satisfies { [K in HarnessName]: HarnessCatalogEntry & { name: K } };

export function harnessTakesTools(name: AgentHarnessName): boolean {
	return isCustomHarness(name) || HARNESS_CATALOG[name].tools;
}
