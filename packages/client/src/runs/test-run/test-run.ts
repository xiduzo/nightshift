import type { StepSummary } from "../types";

export { isTestRun } from "@nightshift/engine/run-status";

export const TEST_RUN_LABEL = "Test run";

export const TEST_RUN_HINT =
	"You started it from the editor with pinned or skipped nodes. Only its spend counts in your numbers.";

export function standInLabel(test: NonNullable<StepSummary["test"]>): string {
	return test === "pinned" ? "Pinned output" : "Skipped";
}
