import { type AgentHarnessName, harnessTakesTools } from "@nightshift/flows";

const SWITCHES_MODEL_ON_RESUME: readonly AgentHarnessName[] = [
	"claude-code",
	"opencode",
	"codex",
];

export function chatCanUseTools(harness: AgentHarnessName): boolean {
	return harnessTakesTools(harness);
}

export function resumesOnAnotherModel(harness: AgentHarnessName): boolean {
	return SWITCHES_MODEL_ON_RESUME.includes(harness);
}
