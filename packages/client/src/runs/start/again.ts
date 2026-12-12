import type { RunAgainPreview, RunSummary } from "../types";

export const START_AGAIN_LABEL = "Start again with the newest flow";

export const KEPT_STEP_LABEL = "Kept step";

export function startsAgain(
	run: Pick<RunSummary, "status" | "flowName" | "test" | "walker">,
): boolean {
	return (
		(run.status === "failed" ||
			run.status === "stopped" ||
			run.status === "interrupted") &&
		run.flowName !== null &&
		run.test === undefined &&
		run.walker.thisDevice
	);
}

export function startedAgainAs<
	Run extends Pick<RunSummary, "id" | "createdAt" | "keptFrom">,
>(runId: string, runs: readonly Run[]): Run | null {
	return runs.reduce<Run | null>(
		(newest, run) =>
			run.keptFrom?.runId === runId &&
			(newest === null || run.createdAt > newest.createdAt)
				? run
				: newest,
		null,
	);
}

function listOf(names: readonly string[]): string {
	const quoted = names.map((name) => `"${name}"`);
	if (quoted.length <= 1) return quoted.join("");
	return `${quoted.slice(0, -1).join(", ")} and ${quoted.at(-1)}`;
}

export function startAgainLine(preview: RunAgainPreview): string {
	const { kept, resumesAt, why } = preview;
	if (kept === 0) {
		return `The new run keeps no step and starts at ${listOf(resumesAt)}. ${why}`;
	}
	const steps = `finished ${kept === 1 ? "step" : "steps"}`;
	return resumesAt.length === 0
		? `The new run keeps all ${kept} ${steps} and runs no step again.`
		: `The new run keeps ${kept} ${steps} and goes on at ${listOf(resumesAt)}.`;
}
