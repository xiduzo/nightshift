import type { NoteChangeReason } from "../../../contract";

export const TRIAL_RUNS = 5;
export const TRIAL_RUN_DAYS = 2;
export const SILENT_RUNS = 10;
export const SILENT_DAYS = 7;
export const UNHELPED_REPORTS = 5;
export const WORSE_RUNS = 10;
export const TRIAL_END_RUNS = 20;
export const WRONG_STEPS = 2;
export const WRONG_RUNS = 2;
export const KEPT_WRONG_DAYS = 30;

export const DAY_MS = 24 * 60 * 60 * 1000;

export const RETIRE_WORDS = {
	"wrong-reports": "Steps reported it wrong.",
	"runs-worse": "Runs were worse with it.",
	"not-helped": "No step said that it helped.",
} as const satisfies Partial<Record<NoteChangeReason, string>>;

export const TOLD_WRONG_WORDS = "Steps of 2 runs reported this note wrong.";

export type TrialEffect = {
	verdict: string;
	trends: { finished: string; unplanned: string };
	changedAt: number | null;
};

export type TrialSteps = { helped: number; wrong: number; reported: number };

export type TrialFacts = {
	now: number;
	since: number;
	got: readonly number[];
	steps: TrialSteps;
	lasting: boolean;
	effect: TrialEffect | null;
};

export type TrialVerdict =
	| { verdict: "wait" }
	| { verdict: "restart"; from: number }
	| { verdict: "keep"; reason: "helped" | "not-worse" | "few-runs" }
	| {
			verdict: "retire";
			reason: "wrong-reports" | "runs-worse" | "not-helped";
	  };

export function runDays(got: readonly number[]): number {
	return new Set(got.map((at) => Math.floor(at / DAY_MS))).size;
}

export function judgeTrial(facts: TrialFacts): TrialVerdict {
	const { got, steps, now } = facts;
	if (steps.wrong >= WRONG_STEPS) {
		return { verdict: "retire", reason: "wrong-reports" };
	}
	const changedAt = facts.effect?.changedAt ?? null;
	if (changedAt !== null && changedAt > facts.since) {
		return { verdict: "restart", from: changedAt };
	}
	const tried = got.length >= TRIAL_RUNS && runDays(got) >= TRIAL_RUN_DAYS;
	if (!tried) return { verdict: "wait" };
	if (steps.helped > steps.wrong) return { verdict: "keep", reason: "helped" };
	const compared = facts.effect !== null && facts.effect.verdict !== "few";
	const worse =
		compared &&
		(facts.effect?.trends.finished === "worse" ||
			facts.effect?.trends.unplanned === "worse");
	if (worse && got.length >= WORSE_RUNS) {
		return { verdict: "retire", reason: "runs-worse" };
	}
	if (steps.helped === 0 && steps.reported >= UNHELPED_REPORTS) {
		return { verdict: "retire", reason: "not-helped" };
	}
	if (
		facts.lasting &&
		steps.wrong === 0 &&
		!worse &&
		got.length >= SILENT_RUNS &&
		now - (got[0] ?? now) >= SILENT_DAYS * DAY_MS
	) {
		return { verdict: "keep", reason: compared ? "not-worse" : "few-runs" };
	}
	return steps.helped === 0 && got.length >= TRIAL_END_RUNS
		? { verdict: "retire", reason: "not-helped" }
		: { verdict: "wait" };
}

export type TrialProgress = {
	runs: number;
	runsNeeded: number;
	days: number;
	daysNeeded: number;
};

export function trialProgress(got: readonly number[]): TrialProgress {
	return {
		runs: Math.min(got.length, TRIAL_RUNS),
		runsNeeded: TRIAL_RUNS,
		days: Math.min(runDays(got), TRIAL_RUN_DAYS),
		daysNeeded: TRIAL_RUN_DAYS,
	};
}
