import { dayStart, lastDays } from "./clock";
import { FLOW_HEALTH_DAYS, flowHealthRows } from "./flow-health";
import { NIGHT_RANGES, OVERVIEW_ROWS } from "./measure-types";
import { notTests, type PlacedRun, reportsOf } from "./nights";
import type { RunIn } from "./runs";
import type { DashboardSummaryOf, NightOutput } from "./summary-types";
import { spaceWatch } from "./watch";

export type DashboardScope =
	| {
			kind: "project";
			flows: readonly string[];
	  }
	| {
			kind: "all";
			projectNames: ReadonlyMap<string, string>;
	  };

export type DashboardOptions = {
	now: number;
	timeZone: string;
	scope: DashboardScope;
};

function groupOf(scope: DashboardScope): (run: RunIn) => string {
	return scope.kind === "project"
		? (run) => run.flowName ?? "Quick runs"
		: (run) => scope.projectNames.get(run.projectId) ?? "Removed";
}

function lastDayOf<Run extends RunIn>(
	runs: readonly PlacedRun<Run>[],
): NightOutput<Run> | null {
	const newest = newestOf(notTests(runs)) ?? newestOf(runs);
	if (!newest) return null;
	const ofDay = runs
		.filter(({ day }) => day === newest.day)
		.sort((a, b) => b.run.createdAt - a.run.createdAt);
	return {
		latest: ofDay
			.slice(0, OVERVIEW_ROWS)
			.map(({ run, group }) => ({ ...run, group })),
	};
}

function newestOf<Run extends RunIn>(
	runs: readonly PlacedRun<Run>[],
): PlacedRun<Run> | undefined {
	return runs.reduce<PlacedRun<Run> | undefined>(
		(latest, placed) =>
			latest === undefined || placed.run.createdAt > latest.run.createdAt
				? placed
				: latest,
		undefined,
	);
}

export function summarizeDashboard<Run extends RunIn>(
	runs: readonly Run[],
	options: DashboardOptions,
): DashboardSummaryOf<Run> {
	const { now, timeZone, scope } = options;
	const group = groupOf(scope);
	const placed: PlacedRun<Run>[] = runs.map((run) => ({
		run,
		day: dayStart(run.createdAt, timeZone),
		group: group(run),
	}));
	return {
		nights: NIGHT_RANGES.map((range) => ({
			nights: range,
			reports: reportsOf(range, placed, now, timeZone),
			flows:
				scope.kind === "project"
					? flowHealthRows(scope.flows, runs, now, timeZone, range)
					: null,
		})),
		lastNight: lastDayOf(placed),
		flowHealth:
			scope.kind === "project"
				? flowHealthRows(scope.flows, runs, now, timeZone)
				: null,
		watch: spaceWatch(
			runs,
			now,
			lastDays(FLOW_HEALTH_DAYS, now, timeZone)[0] ?? 0,
		),
	};
}
