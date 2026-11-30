import type { OPENCODE_MODELS } from "@tanstack/ai-opencode";
import { baseCheck, type CliCheck } from "../../doctor";
import { OPENCODE_FACTS } from "../facts-table";
import type { HarnessAdapter } from "../harness-record";

async function opencodeCheck(bin: string): Promise<CliCheck> {
	const { resolved, ...check } = await baseCheck(bin, "OpenCode");
	if (!resolved || check.problem) return check;
	const version =
		check.version?.match(/\d+\.\d+(\.\d+)?/)?.[0] ?? check.version;
	return { ...check, version };
}

const MODELS = [
	"anthropic/claude-opus-4-5",
	"anthropic/claude-sonnet-4-5",
	"openai/gpt-5.2",
	"openai/gpt-5.1-codex",
	"google/gemini-3-pro-preview",
	"opencode/claude-sonnet-4-5",
	"opencode/gpt-5.1-codex",
] as const satisfies typeof OPENCODE_MODELS;

export const OPENCODE_ADAPTER: HarnessAdapter = {
	...OPENCODE_FACTS,
	models: MODELS,
	check: opencodeCheck,
};
