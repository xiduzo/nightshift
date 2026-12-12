import { finishedShare, isTestRun, isUsualRun } from "../../../run-status";
import { cleanerCount, energyPosition, usualEnergy } from "./energy-compare";
import {
	type FlowHealthRow,
	LAST_FLOW_RUNS,
	type LastFlowRun,
	type LatestReport,
} from "./flow-health-types";
import type { DayRange, Spread, TopRows } from "./measure-types";
import type { RunIn } from "./runs";
import { steadinessOf } from "./spend";
import {
	hasEnded,
	reportedTokens,
	spreadOf,
	toLatestReport,
	topRows,
} from "./stats";
import { flowWatch, toWatchRun, type WatchRun } from "./watch";

export const FLOW_HEALTH_DAYS: DayRange = 30;

type PlacedFlowRun = LastFlowRun & {
	costUsd: number;
	costMissing: number;
	costCalls: number;
	tokens: number | null;
	energyWh: number | null;
	measuredWh: number;
	day: number;
	test: boolean;
	usual: boolean;
};

type FlowRuns = {
	name: string;
	mine: PlacedFlowRun[];
	report: LatestReport | null;
	watch: WatchRun[];
};

function placedRunOf(run: RunIn, day: number, test: boolean): PlacedFlowRun {
	return {
		runId: run.id,
		status: run.status,
		startedAt: run.createdAt,
		costUsd: run.costUsd,
		costMissing: run.costMissing,
		costCalls: run.costCalls,
		tokens: reportedTokens(run),
		energyWh: run.energy?.wh ?? null,
		measuredWh: run.energy?.measuredWh ?? 0,
		cleaner: run.hour?.cleaner ?? null,
		day,
		test,
		usual: isUsualRun(run),
	};
}

function placedSubflowOf(
	run: RunIn,
	subflow: RunIn["subflows"][number],
	day: number,
	test: boolean,
): PlacedFlowRun {
	return {
		runId: run.id,
		status: subflow.status,
		startedAt: subflow.startedAt,
		costUsd: subflow.costUsd,
		costMissing: subflow.costMissing,
		costCalls: subflow.costCalls,
		tokens: null,
		energyWh: null,
		measuredWh: 0,
		cleaner: null,
		day,
		test,
		usual: !test,
	};
}

function newerReport(
	newest: LatestReport | undefined,
	run: RunIn,
): LatestReport | undefined {
	const report = toLatestReport(run);
	return report && (newest === undefined || report.endedAt > newest.endedAt)
		? report
		: newest;
}

function flowRunsOf(
	flows: readonly string[],
	runs: readonly RunIn[],
	now: number,
	dayOf: (at: number) => number,
): FlowRuns[] {
	const placed = new Map<string, PlacedFlowRun[]>(
		flows.map((name) => [name, []]),
	);
	const reports = new Map<string, LatestReport>();
	const watched = new Map<string, WatchRun[]>();
	for (const run of runs) {
		const test = isTestRun(run);
		const own = run.flowName === null ? undefined : placed.get(run.flowName);
		if (own && run.flowName !== null) {
			own.push(placedRunOf(run, dayOf(run.createdAt), test));
			if (!test) {
				const report = newerReport(reports.get(run.flowName), run);
				if (report) reports.set(run.flowName, report);
				const watch = watched.get(run.flowName);
				if (watch) watch.push(toWatchRun(run, now));
				else watched.set(run.flowName, [toWatchRun(run, now)]);
			}
		}
		for (const subflow of run.subflows) {
			placed
				.get(subflow.flowName)
				?.push(placedSubflowOf(run, subflow, dayOf(subflow.startedAt), test));
		}
	}
	return flows.map((name) => ({
		name,
		mine: notTests(placed.get(name) ?? []),
		report: reports.get(name) ?? null,
		watch: watched.get(name) ?? [],
	}));
}

function finishedCostOf(finished: readonly PlacedFlowRun[]): {
	cost: Spread | null;
	tokenUse: Spread | null;
	unknown: number;
	free: number;
} {
	const costly = finished.filter((run) => run.costCalls > 0);
	const known = costly.filter((run) => run.costMissing === 0);
	const reported = known.flatMap((run) =>
		run.tokens === null ? [] : [run.tokens],
	);
	return {
		cost: spreadOf(known.map((run) => run.costUsd)),
		tokenUse: reported.length === known.length ? spreadOf(reported) : null,
		unknown: costly.filter((run) => run.costMissing > 0).length,
		free: finished.length - costly.length,
	};
}

function notTests(runs: readonly PlacedFlowRun[]): PlacedFlowRun[] {
	return runs.filter((run) => !run.test);
}

function lastRunsOf(mine: readonly PlacedFlowRun[]): LastFlowRun[] {
	return [...mine]
		.sort((a, b) => b.startedAt - a.startedAt)
		.slice(0, LAST_FLOW_RUNS)
		.map(
			(run): LastFlowRun => ({
				runId: run.runId,
				status: run.status,
				startedAt: run.startedAt,
				cleaner: run.cleaner,
			}),
		);
}

export function flowHealthOf(
	flows: readonly string[],
	runs: readonly RunIn[],
	now: number,
	dayOf: (at: number) => number,
): (first: number) => TopRows<FlowHealthRow> {
	const ofFlows = flowRunsOf(flows, runs, now, dayOf).map((flow) => ({
		...flow,
		lastRuns: lastRunsOf(flow.mine),
	}));
	return (first) => {
		const rows = ofFlows.map(
			({ name, mine, report, watch: watchRuns, lastRuns }): FlowHealthRow => {
				const recent = mine.filter((run) => run.usual && run.day >= first);
				const ended = recent.filter(hasEnded);
				const finished = ended.filter((run) => run.status === "finished");
				const unfinished = ended.filter((run) => run.status !== "finished");
				const { cost, tokenUse, unknown, free } = finishedCostOf(finished);
				const energy = usualEnergy(finished.map((run) => run.energyWh));
				const latest = [...finished]
					.sort((a, b) => b.startedAt - a.startedAt)
					.find((run) => run.energyWh !== null);
				const watch = flowWatch(watchRuns, now, first);
				return {
					name,
					last: lastRuns[0] ?? null,
					lastRuns,
					runs: recent.length,
					rate: finishedShare(finished.length, ended.length),
					cost,
					tokenUse,
					energy,
					energyLast:
						latest?.energyWh == null
							? null
							: {
									wh: latest.energyWh,
									measuredWh: latest.measuredWh,
									position: energyPosition(latest.energyWh, energy),
								},
					cleaner: cleanerCount(recent.map((run) => run.cleaner)),
					unknownCost: unknown,
					freeRuns: free,
					unfinished: {
						count: unfinished.length,
						costUsd: unfinished.reduce((total, run) => total + run.costUsd, 0),
						tokens: unfinished.reduce(
							(total, run) => total + (run.tokens ?? 0),
							0,
						),
					},
					...(report ? { report } : {}),
					watch,
					steady: {
						cost: steadinessOf(cost),
						time: steadinessOf(watch.length),
					},
				};
			},
		);
		return topRows(
			rows.sort(
				(a, b) =>
					b.runs - a.runs ||
					(b.last?.startedAt ?? 0) - (a.last?.startedAt ?? 0),
			),
		);
	};
}
