import { isRecord } from "@nightshift/flows";

export type SubagentTask = {
	agent: string | null;
	description: string | null;
	prompt: string | null;
	model: string | null;
};

const SUBAGENT_TOOLS = new Set(["agent", "task"]);

function field(input: Record<string, unknown>, name: string): string | null {
	const value = input[name];
	return typeof value === "string" && value.trim() !== "" ? value : null;
}

export function subagentTask(
	name: string,
	input: unknown,
): SubagentTask | null {
	if (!SUBAGENT_TOOLS.has(name.toLowerCase())) return null;
	if (!isRecord(input)) return null;
	const task: SubagentTask = {
		agent: field(input, "subagent_type"),
		description: field(input, "description"),
		prompt: field(input, "prompt"),
		model: field(input, "model"),
	};
	return (task.agent ?? task.prompt ?? task.description) ? task : null;
}

export function isLaunchNotice(result: string): boolean {
	return /^\s*Async agent launched/i.test(result);
}
