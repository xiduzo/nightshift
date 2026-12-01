import type { JsonValue } from "../../nodes";

export const runFields = [
	"branch",
	"base_branch",
	"index",
	"worktree",
	"base_ref",
	"flow",
	"due_at",
] as const;
export type RunField = (typeof runFields)[number];

export type NodeOutputs = Record<string, Record<string, JsonValue>>;

export type TemplateContext = {
	nodes: NodeOutputs;
	inputs: Record<string, JsonValue>;
	run: Record<RunField, string>;
	vars?: Record<string, JsonValue>;
	cascade?: Record<string, JsonValue>;
};

export type RefContext = Omit<TemplateContext, "run"> &
	Partial<Pick<TemplateContext, "run">>;

export type TemplateRef = { name: string; path: string[]; raw: string };
