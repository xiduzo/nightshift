import {
	cronToTimeAndDays,
	type Schedule,
	timeAndDaysToCron,
} from "@nightshift/flows";

export const LATE_CHOICES: readonly { minutes: string; label: string }[] = [
	{ minutes: "", label: "15 minutes" },
	{ minutes: "60", label: "1 hour" },
	{ minutes: "360", label: "6 hours" },
	{ minutes: "1440", label: "1 day" },
	{ minutes: "4320", label: "3 days" },
	{ minutes: "10080", label: "7 days" },
];

export const WEEK = [
	{ day: 1, short: "Mon", long: "Monday" },
	{ day: 2, short: "Tue", long: "Tuesday" },
	{ day: 3, short: "Wed", long: "Wednesday" },
	{ day: 4, short: "Thu", long: "Thursday" },
	{ day: 5, short: "Fri", long: "Friday" },
	{ day: 6, short: "Sat", long: "Saturday" },
	{ day: 0, short: "Sun", long: "Sunday" },
];
export const EVERY_DAY = [0, 1, 2, 3, 4, 5, 6];
export const WEEKDAYS = [1, 2, 3, 4, 5];
export const DEFAULT_TIME = "22:00";
export const DEFAULT_STOP = "07:00";

export type When =
	| { mode: "simple"; time: string; days: number[] }
	| { mode: "cron"; cron: string };

export function initialWhen(schedule: Schedule | null): When {
	if (!schedule?.cron) {
		return { mode: "simple", time: DEFAULT_TIME, days: EVERY_DAY };
	}
	const simple = cronToTimeAndDays(schedule.cron);
	return simple
		? { mode: "simple", ...simple }
		: { mode: "cron", cron: schedule.cron };
}

export function cronOf(when: When): string | null {
	if (when.mode === "cron") return when.cron.trim() || null;
	return timeAndDaysToCron({ time: when.time, days: when.days });
}

const DAY_MINUTES = 24 * 60;
const MIN_WAIT_MINUTES = 15;

function minutesOf(hhmm: string): number | null {
	const match = /^(\d{2}):(\d{2})$/.exec(hhmm);
	if (!match) return null;
	return Number(match[1]) * 60 + Number(match[2]);
}

export function latestStart(time: string, waitMinutes: string): string {
	const start = minutesOf(time);
	if (start === null || waitMinutes === "") return "";
	const at = (start + Number(waitMinutes)) % DAY_MINUTES;
	return `${String(Math.floor(at / 60)).padStart(2, "0")}:${String(at % 60).padStart(2, "0")}`;
}

export function waitUntilLatest(time: string, latest: string): string | null {
	const start = minutesOf(time);
	const end = minutesOf(latest);
	if (start === null || end === null) return null;
	const wait = (end - start + DAY_MINUTES) % DAY_MINUTES || DAY_MINUTES;
	return String(Math.max(MIN_WAIT_MINUTES, wait));
}
