import { type DayStarts, lastDays } from "./clock";
import { FLOW_HEALTH_DAYS, flowHealthOf } from "./flow-health";
import { DAY_RANGES, type DayRange, OVERVIEW_ROWS } from "./measure-types";
import { notTests, type PlacedRun, reportsOf } from "./nights";
import type { RunIn } from "./runs";
import { cleanerOf } from "./spend-energy";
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
	days: DayStarts;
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

function cleanerAgainstBefore<Run extends RunIn>(
	placed: readonly PlacedRun<Run>[],
	range: DayRange,
	now: number,
	timeZone: string,
) {
	const days = lastDays(range * 2, now, timeZone);
	const from = days[0] ?? now;
	const split = days[range] ?? now;
	const own = notTests(placed).map(({ run }) => run);
	return {
		now: cleanerOf(own.filter((run) => run.createdAt >= split)),
		before: cleanerOf(
			own.filter((run) => run.createdAt >= from && run.createdAt < split),
		),
	};
}

export function summarizeDashboard<Run extends RunIn>(
	runs: readonly Run[],
	options: DashboardOptions,
): DashboardSummaryOf<Run> {
	const { now, timeZone, days, scope } = options;
	const group = groupOf(scope);
	const dayOf = days(timeZone);
	const placed: PlacedRun<Run>[] = runs.map((run) => ({
		run,
		day: dayOf(run.createdAt),
		group: group(run),
	}));
	const health =
		scope.kind === "project"
			? flowHealthOf(scope.flows, runs, now, dayOf)
			: null;
	const firstOf = (range: DayRange) => lastDays(range, now, timeZone)[0] ?? 0;
	const ranges = DAY_RANGES.map((range) => ({
		range,
		reports: reportsOf(range, placed, now, timeZone),
		flows: health?.(firstOf(range)) ?? null,
		cleaner: cleanerAgainstBefore(placed, range, now, timeZone),
	}));
	return {
		ranges,
		lastNight: lastDayOf(placed),
		flowHealth:
			ranges.find(({ range }) => range === FLOW_HEALTH_DAYS)?.flows ?? null,
		watch: spaceWatch(runs, now, firstOf(FLOW_HEALTH_DAYS)),
	};
}
