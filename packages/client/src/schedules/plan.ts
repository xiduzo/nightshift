import { isPausedTonight } from "./tonight";
import type { ScheduleSummary } from "./types";
import { scheduleName } from "./words";

const DAY_MS = 24 * 60 * 60 * 1000;

export type PlannedSchedule = {
	projectId: string;
	projectName: string;
	schedule: ScheduleSummary;
};

export type SchedulePlan = {
	soon: PlannedSchedule[];
	later: PlannedSchedule[];
	idle: PlannedSchedule[];
};

export function startsOnTime(schedule: ScheduleSummary): boolean {
	return schedule.enabled && !schedule.webhook && schedule.nextAt !== null;
}

export function schedulePlan(
	entries: readonly PlannedSchedule[],
	now: number,
): SchedulePlan {
	const plan: SchedulePlan = { soon: [], later: [], idle: [] };
	for (const entry of entries) {
		const { schedule } = entry;
		if (!startsOnTime(schedule)) plan.idle.push(entry);
		else if (
			isPausedTonight(schedule, now) ||
			(schedule.nextAt ?? 0) - now < DAY_MS
		) {
			plan.soon.push(entry);
		} else plan.later.push(entry);
	}
	const byNext = (a: PlannedSchedule, b: PlannedSchedule) =>
		(a.schedule.nextAt ?? 0) - (b.schedule.nextAt ?? 0);
	const paused = (entry: PlannedSchedule) =>
		isPausedTonight(entry.schedule, now) ? 1 : 0;
	plan.soon.sort((a, b) => paused(a) - paused(b) || byNext(a, b));
	plan.later.sort(byNext);
	plan.idle.sort((a, b) =>
		scheduleName(a.schedule).localeCompare(scheduleName(b.schedule)),
	);
	return plan;
}
