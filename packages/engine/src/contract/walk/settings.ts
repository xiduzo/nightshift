import type { ResolvedPolicy } from "@nightshift/flows";

export type WalkSettings = {
	maxConcurrentRuns: number;
	maxStepsPerRun: number;
	budgetUsd: number | null;
	maxTurns: number | null;
	policy: Omit<
		ResolvedPolicy,
		"maxSteps" | "resumeInterruptedRuns" | "budgetUsd" | "maxTurns"
	>;
};
