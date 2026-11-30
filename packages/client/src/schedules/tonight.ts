import type { ScheduleSummary } from "./types";

export function isPausedTonight(
	schedule: Pick<ScheduleSummary, "pausedUntil">,
	now: number,
): boolean {
	return schedule.pausedUntil !== undefined && schedule.pausedUntil > now;
}
