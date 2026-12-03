import { finishedShare, isTestRun } from "../../../run-status";
import { dayStart, lastDays } from "./clock";
import { energyPosition } from "./energy-position";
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
import { flowWatch, watchRunsOf } from "./watch";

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
};

function runsOf(
	name: string,
	runs: readonly RunIn[],
	timeZone: string,
): PlacedFlowRun[] {
	return runs.flatMap((run) => [
		...(run.flowName === name
			? [
					{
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
						day: dayStart(run.createdAt, timeZone),
						test: isTestRun(run),
					},
				]
			: []),
		...run.subflows
			.filter((subflow) => subflow.flowName === name)
			.map((subflow) => ({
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
				day: dayStart(subflow.startedAt, timeZone),
				test: isTestRun(run),
			})),
	]);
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

function reportOf(name: string, runs: readonly RunIn[]): LatestReport | null {
	let newest: LatestReport | null = null;
	for (const run of runs) {
		if (run.flowName !== name || isTestRun(run)) continue;
		const report = toLatestReport(run);
		if (report && (newest === null || report.endedAt > newest.endedAt)) {
			newest = report;
		}
	}
	return newest;
}

export function flowHealthRows(
	flows: readonly string[],
	runs: readonly RunIn[],
	now: number,
	timeZone: string,
	days: DayRange = FLOW_HEALTH_DAYS,
): TopRows<FlowHealthRow> {
	const first = lastDays(days, now, timeZone)[0] ?? 0;
	const rows = flows.map((name): FlowHealthRow => {
		const mine = notTests(runsOf(name, runs, timeZone));
		const lastRuns = [...mine]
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
		const report = reportOf(name, runs);
		const recent = mine.filter((run) => run.day >= first);
		const ended = recent.filter(hasEnded);
		const finished = ended.filter((run) => run.status === "finished");
		const unfinished = ended.filter((run) => run.status !== "finished");
		const { cost, tokenUse, unknown, free } = finishedCostOf(finished);
		const energyKnown = finished.flatMap((run) =>
			run.energyWh === null ? [] : [run.energyWh],
		);
		const placed = recent.filter((run) => run.cleaner !== null);
		const energy =
			energyKnown.length === finished.length ? spreadOf(energyKnown) : null;
		const latest = [...finished]
			.sort((a, b) => b.startedAt - a.startedAt)
			.find((run) => run.energyWh !== null);
		const watch = flowWatch(watchRunsOf(name, runs, now), now, first);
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
			cleaner:
				placed.length === 0
					? null
					: {
							in: placed.filter((run) => run.cleaner).length,
							of: placed.length,
						},
			unknownCost: unknown,
			freeRuns: free,
			unfinished: {
				count: unfinished.length,
				costUsd: unfinished.reduce((total, run) => total + run.costUsd, 0),
				tokens: unfinished.reduce((total, run) => total + (run.tokens ?? 0), 0),
			},
			...(report ? { report } : {}),
			watch,
			steady: { cost: steadinessOf(cost), time: steadinessOf(watch.length) },
		};
	});
	return topRows(
		rows.sort(
			(a, b) =>
				b.runs - a.runs || (b.last?.startedAt ?? 0) - (a.last?.startedAt ?? 0),
		),
	);
}
