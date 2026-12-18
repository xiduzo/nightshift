import type { Schedule } from "@nightshift/flows";
import type { ScheduleSummary } from "@/shared/api";

export function plain(summary: ScheduleSummary): Schedule {
	const {
		nextAt: _next,
		last: _last,
		held: _held,
		deliveries: _deliveries,
		issues: _issues,
		...schedule
	} = summary;
	return schedule;
}
