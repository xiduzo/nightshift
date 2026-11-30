import type { NoteChangeReason } from "../../../contract";

export const TRIAL_RUNS = 5;
export const TRIAL_DAYS = 14;
export const WRONG_RUNS = 2;
export const KEPT_WRONG_DAYS = 30;

export const DAY_MS = 24 * 60 * 60 * 1000;

export const RETIRE_WORDS = {
	"wrong-reports": "Steps reported it wrong.",
	"runs-worse": "Runs were worse with it.",
	stranded: "Its flow or its step is gone.",
	unused: "No step ran where it applies for 30 days.",
	"left-out": "No step got it for 30 days.",
} as const satisfies Partial<Record<NoteChangeReason, string>>;

export const TOLD_WRONG_WORDS = "Steps of 2 runs reported this note wrong.";

export type TrialEffect = {
	verdict: string;
	trends: { finished: string; unplanned: string };
	changedAt: number | null;
};

export type TrialFacts = {
	now: number;
	since: number;
	got: readonly number[];
	wrongRuns: number;
	effect: TrialEffect | null;
};

export type TrialVerdict =
	| { verdict: "wait" }
	| { verdict: "restart"; from: number }
	| { verdict: "keep"; reason: "not-worse" | "few-runs" }
	| { verdict: "retire"; reason: "wrong-reports" | "runs-worse" };

export function judgeTrial(facts: TrialFacts): TrialVerdict {
	if (facts.wrongRuns >= WRONG_RUNS) {
		return { verdict: "retire", reason: "wrong-reports" };
	}
	const changedAt = facts.effect?.changedAt ?? null;
	if (changedAt !== null && changedAt > facts.since) {
		return { verdict: "restart", from: changedAt };
	}
	const due =
		facts.got.length >= TRIAL_RUNS ||
		facts.now - facts.since >= TRIAL_DAYS * DAY_MS;
	if (!due) return { verdict: "wait" };
	if (!facts.effect || facts.effect.verdict === "few") {
		return { verdict: "keep", reason: "few-runs" };
	}
	const { finished, unplanned } = facts.effect.trends;
	return finished === "worse" || unplanned === "worse"
		? { verdict: "retire", reason: "runs-worse" }
		: { verdict: "keep", reason: "not-worse" };
}

export type TrialProgress = {
	runs: number;
	runsNeeded: number;
	days: number;
	daysNeeded: number;
};

export function trialProgress(
	since: number,
	runs: number,
	now: number,
): TrialProgress {
	return {
		runs: Math.min(runs, TRIAL_RUNS),
		runsNeeded: TRIAL_RUNS,
		days: Math.min(Math.max(Math.floor((now - since) / DAY_MS), 0), TRIAL_DAYS),
		daysNeeded: TRIAL_DAYS,
	};
}
