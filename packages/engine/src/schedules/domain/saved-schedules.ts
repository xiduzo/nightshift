import type { Schedule } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";

export function withTimeZone(
	schedules: readonly Schedule[],
	timeZone: string,
): Schedule[] {
	return schedules.map((schedule) =>
		schedule.timeZone === undefined &&
		(schedule.cron !== undefined || schedule.stopAt !== undefined)
			? { ...schedule, timeZone }
			: schedule,
	);
}

export const SCHEDULE_NOT_FOUND =
	"This schedule does not exist. Someone may have removed it.";

export function scheduleOf(
	schedules: readonly Schedule[],
	scheduleId: string,
): Schedule {
	const schedule = schedules.find((one) => one.id === scheduleId);
	if (!schedule) throw new Refusal("not-found", SCHEDULE_NOT_FOUND);
	return schedule;
}

export function withSchedule(
	schedules: readonly Schedule[],
	changed: Schedule,
): Schedule[] {
	return schedules.map((one) => (one.id === changed.id ? changed : one));
}
