import { TZDate, tz } from "@date-fns/tz";
import { UTCDate } from "@date-fns/utc";
import {
	addDays,
	type ContextOptions,
	getDate,
	getDay,
	getHours,
	getMinutes,
	getMonth,
	getYear,
	startOfDay,
} from "date-fns";

export type Instant = number;

export const MINUTE_MS = 60_000;
export const HOUR_MS = 60 * MINUTE_MS;
export const DAY_MS = 24 * HOUR_MS;

export function now(): Instant {
	return Date.now();
}

export function asDate(at: Instant = now()): Date {
	return new UTCDate(at);
}

export function instant(value: Date): Instant {
	return value.getTime();
}

export function instantOrNull(value: Date | null | undefined): Instant | null {
	return value == null ? null : value.getTime();
}

export function iso(at: Instant): string {
	return new UTCDate(at).toISOString();
}

export function parseInstant(text: string): number {
	return Date.parse(text);
}

export function utc(
	year: number,
	month: number,
	day = 1,
	hour = 0,
	minute = 0,
	second = 0,
	millisecond = 0,
): Instant {
	return new UTCDate(
		year,
		month,
		day,
		hour,
		minute,
		second,
		millisecond,
	).getTime();
}

export function localZone(): string {
	try {
		return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
	} catch {
		return "UTC";
	}
}

function zone(timeZone: string): ContextOptions<Date> {
	return { in: tz(timeZone) };
}

export function isTimeZone(timeZone: string): boolean {
	return (
		timeZone.length > 0 && !Number.isNaN(new TZDate(0, timeZone).getTime())
	);
}

export type Wall = {
	year: number;
	month: number;
	day: number;
	hour: number;
	minute: number;
	second: number;
	weekday: number;
};

export function wall(at: Instant, timeZone: string = localZone()): Wall {
	const inZone = zone(timeZone);
	return {
		year: getYear(at, inZone),
		month: getMonth(at, inZone) + 1,
		day: getDate(at, inZone),
		hour: getHours(at, inZone),
		minute: getMinutes(at, inZone),
		second: new TZDate(at, timeZone).getSeconds(),
		weekday: getDay(at, inZone),
	};
}

export type WallTime = {
	year: number;
	month: number;
	day: number;
	hour?: number;
	minute?: number;
	second?: number;
	millisecond?: number;
};

export function atWall(
	time: WallTime,
	timeZone: string = localZone(),
): Instant {
	return new TZDate(
		time.year,
		time.month - 1,
		time.day,
		time.hour ?? 0,
		time.minute ?? 0,
		time.second ?? 0,
		time.millisecond ?? 0,
		timeZone,
	).getTime();
}

export function atLocal(
	year: number,
	month: number,
	day = 1,
	hour = 0,
	minute = 0,
	second = 0,
	millisecond = 0,
	timeZone: string = localZone(),
): Instant {
	return atWall(
		{
			year,
			month: month + 1,
			day,
			hour,
			minute,
			second,
			millisecond,
		},
		timeZone,
	);
}

export function lastDays(
	count: number,
	at: Instant,
	timeZone: string,
): Instant[] {
	const inZone = zone(timeZone);
	const today = startOfDay(at, inZone);
	return Array.from({ length: count }, (_, index) =>
		startOfDay(addDays(today, -(count - 1 - index), inZone), inZone).getTime(),
	);
}

export function dayStart(at: Instant, timeZone: string = localZone()): Instant {
	return startOfDay(at, zone(timeZone)).getTime();
}

export function minuteOfDay(at: Instant, timeZone: string): number {
	const inZone = zone(timeZone);
	return getHours(at, inZone) * 60 + getMinutes(at, inZone);
}

export function hourOf(at: Instant, timeZone: string = localZone()): number {
	return getHours(at, zone(timeZone));
}

export function nextClockTime(
	at: Instant,
	hour: number,
	minute: number,
	timeZone: string = localZone(),
): Instant {
	const shown = wall(at, timeZone);
	const fields = {
		year: shown.year,
		month: shown.month,
		day: shown.day,
		hour,
		minute,
		second: 0,
		millisecond: 0,
	};
	const today = atWall(fields, timeZone);
	if (today > at) return today;
	return atWall({ ...fields, day: shown.day + 1 }, timeZone);
}

export function dayKey(at: Instant, timeZone: string): string {
	const shown = wall(at, timeZone);
	const month = String(shown.month).padStart(2, "0");
	const day = String(shown.day).padStart(2, "0");
	return `${shown.year}-${month}-${day}`;
}
