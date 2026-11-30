import { nextTimeOfDay, type Schedule } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";

export const PAUSE_TONIGHT_UNTIL = "06:00";

export function pauseTonightEnds(
	nextStart: number,
	timeZone?: string,
): number | null {
	return nextTimeOfDay(PAUSE_TONIGHT_UNTIL, nextStart, timeZone);
}

export function pausedAt(schedule: Schedule, at: number): boolean {
	return schedule.pausedUntil !== undefined && schedule.pausedUntil > at;
}

export function withoutPause(schedule: Schedule): Schedule {
	const { pausedUntil: _pause, ...rest } = schedule;
	return rest;
}

export function withoutEndedPause(schedule: Schedule, at: number): Schedule {
	if (schedule.pausedUntil === undefined || pausedAt(schedule, at)) {
		return schedule;
	}
	const { pausedUntil: _ended, ...rest } = schedule;
	return rest;
}

export function pausedTonight(
	schedule: Schedule,
	nextStart: number | null,
): Schedule {
	if (nextStart === null) {
		throw new Refusal(
			"invalid",
			!schedule.enabled
				? "This schedule is off. It starts nothing tonight."
				: schedule.webhook
					? "This schedule starts on a webhook. It has no times to pause."
					: "This schedule has no next start to pause.",
		);
	}
	const until = pauseTonightEnds(nextStart, schedule.timeZone);
	if (until === null) {
		throw new Refusal("invalid", "This schedule has no next start to pause.");
	}
	return { ...schedule, pausedUntil: until };
}

export type SchedulePause = {
	pausedUntil: number | null;
	nextAt: number | null;
};
