import { describe, expect, test } from "bun:test";
import { parseInstant } from "@nightshift/time";
import type { AnswerCost } from "../../assistant";
import type { RunSummary } from "../../read";
import { NO_METRICS } from "../adapters/out/in-memory-neighbours";
import { dayStartsIn as dayStarts } from "./domain/clock";
import type { RunRung } from "./domain/runs";
import { steadinessOf, summarizeSpend } from "./domain/spend";
import { spreadOf } from "./domain/stats";

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const NOW = parseInstant("2026-10-21T15:00:00Z");

let next = 0;

function aRun(fields: Partial<RunSummary> = {}): RunSummary {
	next += 1;
	const walker = { id: "device-1", name: "this computer", thisDevice: true };
	return {
		id: `run-${next}`,
		projectId: "p1",
		walker,
		device: walker,
		trigger: { kind: "manual" },
		startedBy: null,
		flowName: "night",
		title: `Run ${next}`,
		worktreePath: "",
		branch: `nightshift/run-${next}`,
		baseRef: "main",
		status: "finished",
		reason: null,
		result: "done",
		wakeAt: null,
		signal: null,
		inputs: {},
		stopAt: null,
		stopAfterStep: false,
		createdAt: NOW - HOUR,
		endedAt: NOW,
		costUsd: 1,
		costEstimated: false,
		costMissing: 0,
		costCalls: 1,
		warnings: [],
		subflows: [],
		gates: [],
		sleeps: [],
		neededYou: [],
		metrics: NO_METRICS,
		lastActivityAt: NOW - HOUR,
		endReason: "finished",
		...fields,
	};
}

const cost = (costUsd: number, daysAgo = 0, more: Partial<RunSummary> = {}) =>
	aRun({ costUsd, createdAt: NOW - HOUR - daysAgo * DAY, ...more });

const landed = (nodeId: string, costUsd: number, times = 1): RunRung => ({
	ladder: "work",
	nodeId,
	rung: "first",
	by: "agent",
	tier: null,
	landed: times,
	costUsd,
	costEstimated: false,
	costMissing: 0,
});

const withSteps = (
	nodes: Record<string, number>,
	more: Partial<RunSummary> = {},
) =>
	aRun({
		costUsd: Object.values(nodes).reduce((sum, usd) => sum + usd, 0),
		metrics: {
			wallMs: null,
			agentMs: 0,
			gateWaitMs: 0,
			tokens: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
			costBasis: "billed",
			prUrl: null,
			ladder: Object.entries(nodes).map(([nodeId, usd]) => landed(nodeId, usd)),
		},
		...more,
	});

type RunWithEnergy = RunSummary & {
	energy?: { wh: number; measuredWh?: number } | null;
};

function spend(runs: RunWithEnergy[], days: 7 | 30 | 90 = 7) {
	const range = summarizeSpend(runs, {
		now: NOW,
		timeZone: "UTC",
		days: dayStarts,
	}).ranges.find((r) => r.range === days);
	if (!range) throw new Error(`no range of ${days} days`);
	return range;
}

describe("how steady the cost of a flow is", () => {
	const of = (costs: number[]) => steadinessOf(spreadOf(costs));

	test("too few runs give none", () => {
		expect(of([1, 1])).toBeNull();
		expect(steadinessOf(null)).toBeNull();
	});

	test("the middle half within 20% of a usual run: steady", () => {
		expect(of([0.9, 1, 1, 1.1, 1.3])).toBe("steady");
	});

	test("a wider middle half: varies", () => {
		expect(of([0.5, 0.6, 1, 1.5, 1.8])).toBe("varies");
	});

	test("one run over twice a usual run is not steady", () => {
		expect(of([1, 1, 1, 1, 1, 1, 1, 1, 2.5])).toBe("varies");
	});

	test("one run over four times a usual run: unsteady", () => {
		expect(of([1, 1, 1, 1, 1, 1, 1, 1, 6])).toBe("unsteady");
	});

	test("a quarter of the runs over twice a usual run: unsteady", () => {
		expect(of([1, 1, 1, 3, 3])).toBe("unsteady");
	});
});

describe("what the runs cost", () => {
	test("the total holds every run of the days and the time they ran", () => {
		const range = spend([
			cost(2),
			cost(3, 1, { endedAt: NOW - DAY }),
			cost(5, 8),
			cost(7, 20),
		]);
		expect(range.total).toBe(5);
		expect(range.ms).toBe(2 * HOUR);
		expect(range.runs).toBe(2);
		expect(range.perNight.at(-1)).toMatchObject({ costUsd: 2 });
		expect(range.perNight.at(-2)).toMatchObject({ costUsd: 3 });
	});

	test("the flows and the quick runs add up to the total", () => {
		const range = spend([
			cost(2),
			cost(3, 0, { flowName: "day" }),
			cost(4, 0, { flowName: "night", projectId: "p2" }),
			cost(1, 0, { flowName: null }),
		]);
		expect(range.flows.map((flow) => [flow.key, flow.spent])).toEqual([
			["p2/night", 4],
			["p1/day", 3],
			["p1/night", 2],
		]);
		expect(range.quick).toEqual({ runs: 1, spent: 1 });
		expect(range.total).toBe(10);
	});

	test("a test run counts in the spend, not in a usual run", () => {
		const range = spend([
			cost(1),
			cost(9, 0, { test: { pinned: ["a"], skipped: [] } }),
		]);
		expect(range.flows[0]).toMatchObject({ runs: 2, spent: 10 });
		expect(range.flows[0]?.usual).toMatchObject({ count: 1, median: 1 });
	});

	test("a run that started again and kept steps counts in the spend with what it ran, not in a usual run", () => {
		const range = spend([
			cost(4),
			cost(1, 0, {
				keptFrom: { runId: "r1", endedAt: 1, steps: ["plan", "build"] },
			}),
			cost(4, 0, { keptFrom: { runId: "r1", endedAt: 1, steps: [] } }),
		]);
		expect(range.flows[0]).toMatchObject({ runs: 3, spent: 9 });
		expect(range.flows[0]?.usual).toMatchObject({ count: 2, median: 4 });
	});

	test("the score of a flow is the worst of its run time and tokens", () => {
		const ran = (minutes: number, tokens: number) =>
			aRun({
				createdAt: NOW - minutes * 60_000,
				endedAt: NOW,
				metrics: {
					...NO_METRICS,
					tokens: { ...NO_METRICS.tokens, input: tokens, output: 0 },
				},
			});
		const range = spend([
			ran(10, 100),
			ran(10, 100),
			ran(10, 100),
			ran(60, 100),
		]);
		expect(range.flows[0]?.steady).toEqual({
			time: "unsteady",
			tokens: "steady",
			energy: null,
		});
		expect(range.flows[0]?.score).toEqual({
			steadiness: "unsteady",
			by: "time",
		});
	});

	test("runs with nothing to do count on their own, not in the score", () => {
		const ran = (ms: number, more: Partial<RunSummary> = {}) =>
			aRun({ createdAt: NOW - ms, endedAt: NOW, ...more });
		const checks = Array.from({ length: 10 }, () =>
			ran(3_000, { result: "nothing-to-do", costUsd: 0, costCalls: 0 }),
		);
		const range = spend([
			...checks,
			ran(30 * 60_000),
			ran(30 * 60_000),
			ran(32 * 60_000),
		]);
		const flow = range.flows[0];
		expect(flow).toMatchObject({ runs: 13, spent: 3 });
		expect(flow?.time).toMatchObject({ count: 3, median: 30 * 60_000 });
		expect(flow?.nothing).toMatchObject({
			runs: 10,
			time: { count: 10, median: 3_000 },
		});
		expect(flow?.score).toEqual({ steadiness: "steady", by: "time" });
		expect(range.savings).toEqual([]);
	});

	test("estimated energy never decides the score, measured energy can", () => {
		const used = (wh: number, measuredWh: number) => ({
			...aRun(),
			energy: { wh, measuredWh },
		});
		const estimated = spend([used(1, 0), used(1, 0), used(1, 0), used(9, 0)]);
		expect(estimated.flows[0]?.steady.energy).toBe("unsteady");
		expect(estimated.flows[0]?.score).toEqual({
			steadiness: "steady",
			by: "time",
		});
		const measured = spend([used(1, 1), used(1, 1), used(1, 1), used(9, 9)]);
		expect(measured.flows[0]?.score).toEqual({
			steadiness: "unsteady",
			by: "energy",
		});
	});
});

describe("the ways to save", () => {
	test("runs that did not finish: what they spent and how long they ran", () => {
		const failed = cost(4, 1, { status: "failed", endedAt: NOW - DAY });
		const range = spend([
			cost(1),
			failed,
			cost(2, 2, { status: "stopped", endedAt: NOW - 2 * DAY }),
		]);
		expect(range.savings).toEqual([
			{
				key: "p1/night/unfinished",
				kind: "unfinished",
				projectId: "p1",
				flow: "night",
				saves: 6,
				runs: 2,
				of: 3,
				runId: failed.id,
				energyWh: null,
				ms: 2 * HOUR,
			},
		]);
		expect(range.saves).toBe(6);
		expect(range.savesMs).toBe(2 * HOUR);
		expect(range.flows[0]?.saves).toBe(6);
		expect(range.perNight.at(-2)).toMatchObject({ costUsd: 4, saves: 4 });
	});

	test("one run with nothing to do is no way to save, two are", () => {
		const nothing = { result: "nothing-to-do" } as const;
		expect(spend([cost(1), cost(1, 1, nothing)]).savings).toEqual([]);
		const range = spend([cost(1), cost(1, 1, nothing), cost(2, 2, nothing)]);
		expect(range.savings).toMatchObject([
			{ kind: "nothing", saves: 3, runs: 2, of: 3 },
		]);
	});

	test("a costly run saves what it cost above a usual run, and names its step", () => {
		const usual = Array.from({ length: 5 }, (_, day) =>
			withSteps({ plan: 1, check: 1 }, { createdAt: NOW - HOUR - day * DAY }),
		);
		const dear = withSteps({ plan: 1, check: 9 });
		const range = spend([...usual, dear]);
		expect(range.savings).toEqual([
			{
				key: "p1/night/costly",
				kind: "costly",
				projectId: "p1",
				flow: "night",
				saves: 8,
				runs: 1,
				of: 6,
				runId: dear.id,
				energyWh: null,
				ms: 0,
				step: { nodeId: "check" },
			},
		]);
	});

	test("with few runs no run is costly", () => {
		expect(spend([cost(1), cost(1, 1), cost(9, 2)]).savings).toEqual([]);
	});

	test("a test run is no way to save", () => {
		const test = { pinned: [], skipped: ["a"] };
		expect(
			spend([cost(1), cost(4, 1, { status: "failed", test })]).savings,
		).toEqual([]);
	});

	test("the most saved comes first", () => {
		const range = spend([
			cost(1, 0, { status: "failed" }),
			cost(5, 0, { status: "failed", flowName: "day" }),
		]);
		expect(range.savings.map((saving) => saving.flow)).toEqual([
			"day",
			"night",
		]);
	});
});

const answer = (
	agent: AnswerCost["agent"],
	costUsd: number | null,
	daysAgo = 0,
): AnswerCost => ({
	at: NOW - HOUR - daysAgo * DAY,
	agent,
	entry: null,
	projectId: "p1",
	spaceId: "space",
	personId: "ada",
	inputTokens: 100,
	outputTokens: 10,
	costUsd,
});

describe("what help cost", () => {
	const summarize = (help: AnswerCost[], runs: RunSummary[] = []) =>
		summarizeSpend(runs, { now: NOW, timeZone: "UTC", days: dayStarts, help });
	const days = (spend: ReturnType<typeof summarize>, days: number) =>
		spend.ranges.find((range) => range.range === days)?.help;

	test("without answers, help cost nothing", () => {
		const spend = summarizeSpend([cost(1)], {
			now: NOW,
			timeZone: "UTC",
			days: dayStarts,
		});
		expect(days(spend, 7)).toEqual({
			total: 0,
			answers: 0,
			unknown: 0,
			agents: [],
		});
		expect(spend.helpThisMonth).toBe(0);
	});

	test("the total of the days, split by agent, the most cost first", () => {
		const spend = summarize([
			answer("builder", 0.5),
			answer("improver", 2),
			answer("improver", 1, 3),
			answer("field-writer", 0.25, 6),
			answer("explainer", 4, 10),
		]);
		expect(days(spend, 7)).toEqual({
			total: 3.75,
			answers: 4,
			unknown: 0,
			agents: [
				{ agent: "improver", answers: 2, costUsd: 3 },
				{ agent: "builder", answers: 1, costUsd: 0.5 },
				{ agent: "field-writer", answers: 1, costUsd: 0.25 },
			],
		});
		expect(days(spend, 30)?.total).toBe(7.75);
		expect(days(spend, 30)?.agents[0]).toEqual({
			agent: "explainer",
			answers: 1,
			costUsd: 4,
		});
	});

	test("an answer with no known cost counts as an answer, not in the total", () => {
		const spend = summarize([
			answer("explainer", null),
			answer("explainer", 1),
		]);
		expect(days(spend, 7)).toEqual({
			total: 1,
			answers: 2,
			unknown: 1,
			agents: [{ agent: "explainer", answers: 2, costUsd: 1 }],
		});
	});

	test("help is not in the spend of the runs", () => {
		const spend = summarize([answer("builder", 5)], [cost(2)]);
		const week = spend.ranges.find((range) => range.range === 7);
		expect(week?.total).toBe(2);
		expect(week?.help.total).toBe(5);
	});

	test("this month holds the answers since the first day of the month", () => {
		const spend = summarize([
			answer("builder", 1),
			answer("builder", 2, 20),
			answer("builder", 8, 21),
		]);
		expect(spend.helpThisMonth).toBe(3);
	});

	test("the month starts on the reader's clock", () => {
		const now = parseInstant("2026-10-31T23:30:00Z");
		const help = [{ ...answer("builder", 2), at: now - HOUR }];
		const read = (timeZone: string) =>
			summarizeSpend([], { now, timeZone, days: dayStarts, help })
				.helpThisMonth;
		expect(read("UTC")).toBe(2);
		expect(read("Europe/Amsterdam")).toBe(0);
	});
});

describe("the energy of the spend", () => {
	const wh = (energy: number, daysAgo = 0, more: Partial<RunSummary> = {}) => ({
		...cost(1, daysAgo, more),
		energy: { wh: energy },
	});
	const cleaner = { country: "nl", share: 0.6, cleaner: true };
	const darker = { country: "nl", share: 0.2, cleaner: false };

	test("a range adds the known energy, and a flow counts its cleaner hours", () => {
		const range = spend([
			wh(2, 0, { hour: cleaner }),
			wh(3, 1, { hour: darker }),
			{ ...cost(1, 2), energy: null },
		]);
		expect(range.energy).toMatchObject({
			wh: 5,
			cleaner: { in: 1, of: 2 },
		});
		expect(range.perNight.at(-2)).toMatchObject({ wh: 3 });
		expect(range.flows[0]).toMatchObject({
			energyWh: 5,
			measuredWh: 0,
			cleaner: { in: 1, of: 2 },
		});
	});

	test("a range names the part that was measured on a computer", () => {
		const range = spend([
			{ ...cost(1), energy: { wh: 3, measuredWh: 1 } },
			{ ...cost(1, 1), energy: { wh: 2, measuredWh: 0 } },
		]);
		expect(range.energy).toMatchObject({ wh: 5, measuredWh: 1 });
	});

	test("a way to save names the energy of its runs", () => {
		const range = spend([wh(1), wh(4, 1, { status: "failed" })]);
		expect(range.savings[0]).toMatchObject({
			kind: "unfinished",
			energyWh: 4,
		});
		expect(range.savesWh).toBe(4);
	});

	test("scheduled and webhook runs outside a cleaner hour are a wait to try", () => {
		const scheduled = {
			kind: "schedule",
			scheduleId: "s1",
			at: NOW - DAY,
		} as const;
		const range = spend([
			wh(2, 0, { trigger: scheduled, hour: darker }),
			wh(3, 1, { trigger: scheduled, hour: darker }),
			wh(1, 2, {
				trigger: { kind: "webhook", scheduleId: "s1", at: NOW },
				hour: cleaner,
			}),
			wh(9, 3, { hour: darker }),
		]);
		expect(range.energy.waits).toEqual([
			{
				key: "p1/night",
				projectId: "p1",
				flow: "night",
				outside: 2,
				of: 3,
			},
		]);
	});
});
