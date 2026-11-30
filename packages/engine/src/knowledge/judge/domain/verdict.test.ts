import { describe, expect, test } from "bun:test";
import {
	DAY_MS,
	judgeTrial,
	type TrialEffect,
	type TrialFacts,
	trialProgress,
} from "./verdict";

const NOW = 1_700_000_000_000;
const SINCE = NOW - 3 * DAY_MS;
const effect = (of: Partial<TrialEffect> = {}): TrialEffect => ({
	verdict: "same",
	trends: { finished: "same", unplanned: "same" },
	changedAt: null,
	...of,
});
const runs = (count: number) =>
	Array.from({ length: count }, (_, n) => SINCE + n * 1000);
const facts = (of: Partial<TrialFacts> = {}): TrialFacts => ({
	now: NOW,
	since: SINCE,
	got: runs(5),
	wrongRuns: 0,
	effect: effect(),
	...of,
});

describe("judgeTrial", () => {
	test("reports from 2 runs that it is wrong retire it, before any number", () => {
		expect(
			judgeTrial(
				facts({
					wrongRuns: 2,
					got: runs(1),
					effect: effect({ verdict: "better" }),
				}),
			),
		).toEqual({ verdict: "retire", reason: "wrong-reports" });
		expect(judgeTrial(facts({ wrongRuns: 1, got: runs(1) }))).toEqual({
			verdict: "wait",
		});
	});

	test("under 5 runs that got it and under 14 days, the trial goes on", () => {
		expect(judgeTrial(facts({ got: runs(4) }))).toEqual({ verdict: "wait" });
		expect(judgeTrial(facts({ got: [], effect: null }))).toEqual({
			verdict: "wait",
		});
	});

	test("after 5 runs, a note whose runs are not worse is kept", () => {
		expect(judgeTrial(facts())).toEqual({
			verdict: "keep",
			reason: "not-worse",
		});
		expect(
			judgeTrial(
				facts({
					effect: effect({
						verdict: "better",
						trends: { finished: "better", unplanned: "same" },
					}),
				}),
			),
		).toEqual({ verdict: "keep", reason: "not-worse" });
	});

	test("fewer runs that finish, or more step-ins without a plan, retire it", () => {
		for (const trends of [
			{ finished: "worse", unplanned: "same" },
			{ finished: "better", unplanned: "worse" },
		]) {
			expect(judgeTrial(facts({ effect: effect({ trends }) }))).toEqual({
				verdict: "retire",
				reason: "runs-worse",
			});
		}
	});

	test("after 14 days, a note with too few runs to compare is kept", () => {
		const since = NOW - 14 * DAY_MS;
		expect(judgeTrial(facts({ since, got: [], effect: null }))).toEqual({
			verdict: "keep",
			reason: "few-runs",
		});
		expect(
			judgeTrial(
				facts({
					since,
					got: [since],
					effect: effect({
						verdict: "few",
						trends: { finished: "worse", unplanned: "worse" },
					}),
				}),
			),
		).toEqual({ verdict: "keep", reason: "few-runs" });
	});

	test("a change of the flow after the first run that got it starts the count again", () => {
		const changedAt = SINCE + DAY_MS;
		expect(judgeTrial(facts({ effect: effect({ changedAt }) }))).toEqual({
			verdict: "restart",
			from: changedAt,
		});
		expect(
			judgeTrial(facts({ since: changedAt, effect: effect({ changedAt }) })),
		).toEqual({ verdict: "keep", reason: "not-worse" });
	});
});

describe("trialProgress", () => {
	test("says the runs of the 5 and the days of the 14, and no more", () => {
		expect(trialProgress(NOW - 3.5 * DAY_MS, 2, NOW)).toEqual({
			runs: 2,
			runsNeeded: 5,
			days: 3,
			daysNeeded: 14,
		});
		expect(trialProgress(NOW - 40 * DAY_MS, 9, NOW)).toMatchObject({
			runs: 5,
			days: 14,
		});
	});
});
