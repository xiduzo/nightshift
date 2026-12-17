import {
	finishedShare,
	isTestRun,
	isUsualRun,
	type RunResult,
} from "../../../run-status";
import { cleanerCount, usualEnergy } from "./energy-compare";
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
	didWork,
	hasEnded,
	reportedTokens,
	spreadOf,
	toLatestReport,
	topRows,
} from "./stats";
import { flowWatch, toWatchRun, type WatchRun, workMsOf } from "./watch";

export const FLOW_HEALTH_DAYS: DayRange = 30;

type PlacedFlowRun = Omit<LastFlowRun, "energy"> & {
	costMissing: number;
	costCalls: number;
	tokens: number | null;
	energyWh: number | null;
	measuredWh: number;
	day: number;
	test: boolean;
	usual: boolean;
	result: RunResult | null;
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
		ms: run.endedAt === null ? null : workMsOf(run, run.endedAt),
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
		result: run.result,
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
		ms: subflow.endedAt === null ? null : subflow.endedAt - subflow.startedAt,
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
		result: null,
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
	const known = costly.filter((run) => run.costMissing === 0 && didWork(run));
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
				ms: run.ms,
				costUsd: run.costUsd,
				energy:
					run.energyWh === null
						? null
						: { wh: run.energyWh, measuredWh: run.measuredWh },
			}),
		);
}

export function flowHealthOf(
	flows: readonly string[],
	runs: readonly RunIn[],
	now: number,
	dayOf: (at: number) => number,
): (first: number) => TopRows<FlowHealthRow> {
	const ofFlows = flowRunsOf(flows, runs, now, dayOf).map((flow) => {
		const lastRuns = lastRunsOf(flow.mine);
		return {
			...flow,
			lastRuns,
			lastRate: finishedShare(
				lastRuns.filter((run) => run.status === "finished").length,
				lastRuns.filter(hasEnded).length,
			),
			lastCleaner: cleanerCount(lastRuns.map((run) => run.cleaner)),
		};
	});
	return (first) => {
		const rows = ofFlows.map(
			({
				name,
				mine,
				report,
				watch: watchRuns,
				lastRuns,
				lastRate,
				lastCleaner,
			}): FlowHealthRow => {
				const recent = mine.filter((run) => run.usual && run.day >= first);
				const ended = recent.filter(hasEnded);
				const finished = ended.filter((run) => run.status === "finished");
				const unfinished = ended.filter((run) => run.status !== "finished");
				const { cost, tokenUse, unknown, free } = finishedCostOf(finished);
				const energy = usualEnergy(
					finished.filter(didWork).map((run) => run.energyWh),
				);
				const withEnergy = finished.filter((run) => run.energyWh !== null);
				const energyMeasured =
					withEnergy.length > 0 &&
					withEnergy.every((run) => run.measuredWh >= (run.energyWh ?? 0));
				const unfinishedWh = unfinished.flatMap((run) =>
					run.energyWh === null ? [] : [run.energyWh],
				);
				const watch = flowWatch(watchRuns, now, first);
				return {
					name,
					last: lastRuns[0] ?? null,
					lastRuns,
					runs: recent.length,
					rate: lastRate,
					cost,
					tokenUse,
					energy,
					energyMeasured,
					cleaner: lastCleaner,
					unknownCost: unknown,
					freeRuns: free,
					unfinished: {
						count: unfinished.length,
						costUsd: unfinished.reduce((total, run) => total + run.costUsd, 0),
						tokens: unfinished.reduce(
							(total, run) => total + (run.tokens ?? 0),
							0,
						),
						wh:
							unfinishedWh.length === 0
								? null
								: unfinishedWh.reduce((total, wh) => total + wh, 0),
					},
					...(report ? { report } : {}),
					watch,
					steady: {
						cost: steadinessOf(cost),
						time: steadinessOf(watch.length),
						energy: energyMeasured ? steadinessOf(energy) : null,
					},
				};
			},
		);
		return topRows(
			rows.sort(
				(a, b) =>
					(b.last?.startedAt ?? 0) - (a.last?.startedAt ?? 0) ||
					a.name.localeCompare(b.name),
			),
			rows.length,
		);
	};
}
