import { nextTimeOfDay, type Schedule } from "@nightshift/flows";

const MINUTE_MS = 60_000;

export const HELD_REASON = "The last start still waits for a cleaner hour.";

export const HELD_REMOVED =
	"The start that waited for a cleaner hour was removed.";

export const HELD_GONE =
	"This schedule is off, so its waiting start does not start.";

export function waitEnd(
	schedule: Pick<Schedule, "cleanerWaitMinutes" | "stopAt" | "timeZone">,
	due: number,
): number | null {
	if (schedule.cleanerWaitMinutes === undefined) return null;
	const end = due + schedule.cleanerWaitMinutes * MINUTE_MS;
	if (schedule.stopAt === undefined) return end;
	const stop = nextTimeOfDay(schedule.stopAt, due, schedule.timeZone);
	return stop === null ? end : Math.min(end, stop);
}
