import type { RunStatus, RunSummary } from "../types";

export type FirstPart = "working" | "failed";

export function firstPart(
	run: Pick<RunSummary, "worktreePath">,
	status: RunStatus,
	steps: readonly unknown[],
): FirstPart | null {
	if (run.worktreePath !== "" || steps.length > 0) return null;
	if (status === "running") return "working";
	if (status === "failed") return "failed";
	return null;
}
