import type { BuiltinAgentId } from "@nightshift/flows";

export type ToolTier = "read" | "propose" | "act";

export const TOOL_TIERS: Record<string, ToolTier> = {
	get_draft: "read",
	list_projects: "read",
	list_flows: "read",
	get_flow: "read",
	list_profiles: "read",
	list_tools: "read",
	list_schedules: "read",
	list_runs: "read",
	get_run: "read",
	get_step_transcript: "read",
	get_spend: "read",
	list_revisions: "read",
	get_revision: "read",
	get_prices: "read",
	needs_me: "read",
	search_knowledge: "read",
	read_knowledge: "read",
	check_flow: "propose",
	propose_flow: "propose",
	save_flow: "act",
	start_run: "act",
	stop_run: "act",
	answer_gate: "act",
	save_schedule: "act",
	remove_schedule: "act",
};

const BUILD = [
	"get_draft",
	"list_flows",
	"get_flow",
	"list_profiles",
	"list_tools",
	"check_flow",
	"propose_flow",
] as const;

export const BUILTIN_TOOLS: Record<BuiltinAgentId, readonly string[]> = {
	builder: BUILD,
	improver: [
		...BUILD,
		"list_runs",
		"get_run",
		"get_step_transcript",
		"get_spend",
		"list_revisions",
		"get_revision",
		"get_prices",
	],
	explainer: [],
	"field-writer": [],
	learner: [],
	decider: [],
	"brief-writer": [],
};

export function toolsOf<T extends { name: string }>(
	id: BuiltinAgentId,
	tools: readonly T[],
): T[] {
	const listed = BUILTIN_TOOLS[id];
	return tools.filter((tool) => listed.includes(tool.name));
}

export function toolAnnotations(name: string): {
	readOnlyHint: boolean;
	destructiveHint: boolean;
} {
	const tier = TOOL_TIERS[name] ?? "act";
	return { readOnlyHint: tier !== "act", destructiveHint: tier === "act" };
}
