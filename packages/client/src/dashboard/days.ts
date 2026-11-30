import type { DashboardSummary, NightRange, NightsRange } from "./types";

export function daysOf(
	summary: DashboardSummary,
	range: NightRange,
): NightsRange {
	const found = summary.nights.find((days) => days.nights === range);
	if (!found) throw new Error(`The dashboard has no range of ${range} days.`);
	return found;
}
