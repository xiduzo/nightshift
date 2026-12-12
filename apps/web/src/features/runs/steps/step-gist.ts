import { KEPT_STEP_LABEL, standInLabel } from "@nightshift/client";
import type { StepSummary } from "@/shared/api";

const PROSE_OUTPUT: Partial<Record<StepSummary["nodeType"], string>> = {
	agent: "summary",
	decision: "note",
};

export function stepProse(
	step: Pick<StepSummary, "nodeType" | "outputs">,
): string | undefined {
	const field = PROSE_OUTPUT[step.nodeType];
	const value = field ? step.outputs[field] : undefined;
	return typeof value === "string" && value.trim() ? value.trim() : undefined;
}

export function stepGist(
	step: Pick<
		StepSummary,
		"nodeType" | "outputs" | "error" | "test" | "keptFrom"
	>,
): string | undefined {
	if (step.error) return step.error.split("\n")[0];
	const prose = stepProse(step);
	if (prose) return prose.split("\n")[0];
	const logTail = step.outputs.log_tail;
	if (typeof logTail === "string" && logTail.trim()) {
		return logTail.trim().split("\n").at(-1);
	}
	if (step.test) return standInLabel(step.test);
	return step.keptFrom ? KEPT_STEP_LABEL : undefined;
}
