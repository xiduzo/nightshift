import type { DashboardSummary, DayRange, DayRangeSummary } from "./types";

export function daysOf(
	summary: DashboardSummary,
	range: DayRange,
): DayRangeSummary {
	const found = summary.ranges.find((days) => days.range === range);
	if (!found) throw new Error(`The dashboard has no range of ${range} days.`);
	return found;
}
