import { describe, expect, test } from "bun:test";
import {
	DAY_MS,
	judgeTrial,
	type TrialEffect,
	type TrialFacts,
	type TrialSteps,
	trialProgress,
} from "./verdict";

const NOW = 1_700_000_000_000;
const SINCE = NOW - 9 * DAY_MS;
const effect = (of: Partial<TrialEffect> = {}): TrialEffect => ({
	verdict: "same",
	trends: { finished: "same", unplanned: "same" },
	changedAt: null,
	...of,
});
const runs = (count: number, days = 2) =>
	Array.from(
		{ length: count },
		(_, n) => SINCE + (n % days) * DAY_MS + n * 1000,
	).sort((a, b) => a - b);
const marks = (of: Partial<TrialSteps> = {}): TrialSteps => ({
	helped: 0,
	wrong: 0,
	reported: 0,
	...of,
});
const facts = (of: Partial<TrialFacts> = {}): TrialFacts => ({
	now: NOW,
	since: SINCE,
	got: runs(5),
	steps: marks(),
	lasting: true,
	effect: effect(),
	...of,
});

describe("judgeTrial", () => {
	test("2 steps that call it wrong retire it, before any number", () => {
		expect(
			judgeTrial(
				facts({
					steps: marks({ wrong: 2, helped: 5, reported: 5 }),
					got: runs(1),
					effect: effect({ verdict: "better" }),
				}),
			),
		).toEqual({ verdict: "retire", reason: "wrong-reports" });
		expect(
			judgeTrial(facts({ steps: marks({ wrong: 1 }), got: runs(1) })),
		).toEqual({ verdict: "wait" });
	});

	test("under 5 runs that got it, or runs on 1 day only, the trial goes on", () => {
		const helped = marks({ helped: 3, reported: 3 });
		expect(judgeTrial(facts({ got: runs(4), steps: helped }))).toEqual({
			verdict: "wait",
		});
		expect(judgeTrial(facts({ got: runs(9, 1), steps: helped }))).toEqual({
			verdict: "wait",
		});
		expect(
			judgeTrial(facts({ since: NOW - 90 * DAY_MS, got: [], effect: null })),
		).toEqual({ verdict: "wait" });
	});

	test("a step that got it and said that it helped keeps it", () => {
		expect(
			judgeTrial(facts({ steps: marks({ helped: 1, reported: 4 }) })),
		).toEqual({ verdict: "keep", reason: "helped" });
		expect(
			judgeTrial(facts({ steps: marks({ helped: 1, wrong: 1, reported: 4 }) })),
		).toEqual({ verdict: "wait" });
	});

	test("5 steps that reported and none that it helped retire it", () => {
		expect(judgeTrial(facts({ steps: marks({ reported: 5 }) }))).toEqual({
			verdict: "retire",
			reason: "not-helped",
		});
		expect(judgeTrial(facts({ steps: marks({ reported: 4 }) }))).toEqual({
			verdict: "wait",
		});
	});

	test("a note that no step reports on is kept after 10 runs and 7 days, when it can not expire", () => {
		const quiet = facts({ got: runs(10) });
		expect(judgeTrial(quiet)).toEqual({ verdict: "keep", reason: "not-worse" });
		expect(judgeTrial({ ...quiet, effect: null })).toEqual({
			verdict: "keep",
			reason: "few-runs",
		});
		expect(judgeTrial({ ...quiet, got: runs(9) })).toEqual({ verdict: "wait" });
		expect(judgeTrial({ ...quiet, now: SINCE + 6 * DAY_MS })).toEqual({
			verdict: "wait",
		});
		expect(judgeTrial({ ...quiet, lasting: false })).toEqual({
			verdict: "wait",
		});
		expect(judgeTrial({ ...quiet, steps: marks({ wrong: 1 }) })).toEqual({
			verdict: "wait",
		});
	});

	test("a note that can expire and that no step called a help is retired after 20 runs", () => {
		expect(judgeTrial(facts({ got: runs(20), lasting: false }))).toEqual({
			verdict: "retire",
			reason: "not-helped",
		});
	});

	test("fewer runs that finish, or more step-ins without a plan, retire it after 10 runs", () => {
		for (const trends of [
			{ finished: "worse", unplanned: "same" },
			{ finished: "better", unplanned: "worse" },
		] as const) {
			const worse = facts({ got: runs(10), effect: effect({ trends }) });
			expect(judgeTrial(worse)).toEqual({
				verdict: "retire",
				reason: "runs-worse",
			});
			expect(judgeTrial({ ...worse, got: runs(9) })).toEqual({
				verdict: "wait",
			});
			expect(
				judgeTrial({ ...worse, steps: marks({ helped: 1, reported: 1 }) }),
			).toEqual({ verdict: "keep", reason: "helped" });
		}
	});

	test("a change of the flow after the first run that got it starts the count again", () => {
		const changedAt = SINCE + DAY_MS;
		expect(judgeTrial(facts({ effect: effect({ changedAt }) }))).toEqual({
			verdict: "restart",
			from: changedAt,
		});
	});
});

describe("trialProgress", () => {
	test("says the runs of the 5 and the days of the 2, and no more", () => {
		expect(trialProgress(runs(2, 1))).toEqual({
			runs: 2,
			runsNeeded: 5,
			days: 1,
			daysNeeded: 2,
		});
		expect(trialProgress(runs(9, 4))).toMatchObject({ runs: 5, days: 2 });
	});
});
