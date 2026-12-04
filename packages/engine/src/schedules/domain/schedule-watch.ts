import { lateMinutesOf, type Schedule } from "@nightshift/flows";
import { latestCronTime, nextCronTimes } from "@nightshift/time/cron";
import { pausedAt } from "./pause-tonight";
import { type ScheduleHistory, scheduleKey } from "./schedule-history";

export const SCHEDULE_GRACE_MS = 15 * 60_000;

export type MissedScheduleTime = {
	projectId: string;
	scheduleId: string;
	flow: string;
	at: number;
	timeZone?: string;
};

export type ScheduleMissed = MissedScheduleTime & { spaceId: string };

export type CronSchedule = Schedule & { cron: string; flow: string };

export function cronScheduleOf(schedule: Schedule): CronSchedule | null {
	const { cron, flow } = schedule;
	if (
		cron === undefined ||
		flow === undefined ||
		schedule.webhook !== undefined ||
		!schedule.enabled
	) {
		return null;
	}
	return { ...schedule, cron, flow };
}

export type DueDecision =
	| { kind: "none" }
	| { kind: "missed"; due: number; reason: string; missed: MissedScheduleTime }
	| { kind: "paused"; due: number; reason: string }
	| { kind: "start"; due: number };

export type ScheduleWatch = {
	switchedOff(): void;
	switchedOn(at: number): void;
	watch(projectId: string, scheduleId: string, at: number): void;
	unwatch(projectId: string, scheduleId: string): void;
	decide(
		projectId: string,
		schedule: CronSchedule,
		at: number,
		history: ScheduleHistory | undefined,
	): DueDecision;
	nextStart(
		projectId: string,
		schedule: Schedule,
		at: number,
		history: ScheduleHistory | undefined,
	): number | null;
};

function lateness(ms: number): string {
	const minutes = Math.floor(ms / 60_000);
	if (minutes < 60) return `${minutes} min`;
	const hours = Math.floor(minutes / 60);
	if (hours < 48) {
		return minutes % 60 === 0 ? `${hours} h` : `${hours} h ${minutes % 60} min`;
	}
	return `${Math.floor(hours / 24)} days`;
}

export function createScheduleWatch(startedAt: number): ScheduleWatch {
	const watchedSince = new Map<string, number>();
	let off = false;
	let onSince: number | null = null;

	function timingOf(
		key: string,
		schedule: Schedule,
		due: number,
		at: number,
		current: ScheduleHistory | undefined,
	): "start" | "missed" | "ignore" {
		const late = at - due;
		const window = lateMinutesOf(schedule) * 60_000;
		if (late <= Math.min(SCHEDULE_GRACE_MS, window)) return "start";
		const watched = watchedSince.get(key) ?? at;
		const missedWhileWatching = due >= watched;
		const missedWhileDown = current !== undefined && due < startedAt;
		if (!missedWhileWatching && !missedWhileDown) return "ignore";
		return late <= window ? "start" : "missed";
	}

	return {
		switchedOff() {
			watchedSince.clear();
			off = true;
		},
		switchedOn(at) {
			if (!off) return;
			off = false;
			onSince = at;
		},
		watch(projectId, scheduleId, at) {
			const key = scheduleKey(projectId, scheduleId);
			if (!watchedSince.has(key)) watchedSince.set(key, at);
		},
		unwatch(projectId, scheduleId) {
			watchedSince.delete(scheduleKey(projectId, scheduleId));
		},
		decide(projectId, schedule, at, history) {
			const key = scheduleKey(projectId, schedule.id);
			const due = latestCronTime(schedule.cron, at, schedule.timeZone);
			if (due === null) return { kind: "none" };
			if (history && due <= history.lastAt) return { kind: "none" };
			if (onSince !== null && due < onSince) return { kind: "none" };

			const timing = timingOf(key, schedule, due, at, history);
			if (timing === "ignore") return { kind: "none" };
			if (timing === "missed") {
				return {
					kind: "missed",
					due,
					reason: `Missed by ${lateness(at - due)}. Night Shift was off, or the computer was asleep. This schedule starts at most ${lateness(lateMinutesOf(schedule) * 60_000)} late.`,
					missed: {
						projectId,
						scheduleId: schedule.id,
						flow: schedule.flow,
						at: due,
						...(schedule.timeZone ? { timeZone: schedule.timeZone } : {}),
					},
				};
			}
			if (schedule.pausedUntil !== undefined && due < schedule.pausedUntil) {
				return {
					kind: "paused",
					due,
					reason: "You paused this schedule for tonight.",
				};
			}
			return { kind: "start", due };
		},
		nextStart(projectId, schedule, at, history) {
			const { cron } = schedule;
			if (!schedule.enabled || cron === undefined || schedule.webhook) {
				return null;
			}
			if (pausedAt(schedule, at) && schedule.pausedUntil !== undefined) {
				return (
					nextCronTimes(
						cron,
						schedule.pausedUntil - 1,
						1,
						schedule.timeZone,
					)[0] ?? null
				);
			}
			const due = latestCronTime(cron, at, schedule.timeZone);
			if (
				due !== null &&
				(!history || due > history.lastAt) &&
				timingOf(
					scheduleKey(projectId, schedule.id),
					schedule,
					due,
					at,
					history,
				) === "start"
			) {
				return due;
			}
			return nextCronTimes(cron, at, 1, schedule.timeZone)[0] ?? null;
		},
	};
}
