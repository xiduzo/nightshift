import type { StepSummary } from "../types";

export function mergeSteps(
	fetched: readonly StepSummary[],
	live: ReadonlyMap<string, StepSummary>,
): StepSummary[] {
	const byId = new Map(fetched.map((step) => [step.id, step]));
	for (const [id, step] of live) byId.set(id, step);
	return [...byId.values()].sort((a, b) => a.startedAt - b.startedAt);
}
