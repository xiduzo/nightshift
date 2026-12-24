import { tz } from "@date-fns/tz";
import {
	differenceInCalendarDays,
	differenceInCalendarMonths,
	differenceInCalendarYears,
	differenceInHours,
	differenceInMinutes,
	format,
} from "date-fns";
import { enGB } from "date-fns/locale/en-GB";

import {
	DAY_MS,
	HOUR_MS,
	type Instant,
	localZone,
	MINUTE_MS,
	wall,
} from "./clock";

const STYLES = {
	time: { timeStyle: "short" },
	dateTime: { dateStyle: "medium", timeStyle: "short" },
	dayTime: {
		weekday: "short",
		day: "numeric",
		month: "short",
		hour: "2-digit",
		minute: "2-digit",
	},
	day: { day: "numeric", month: "short" },
	weekdayDate: { weekday: "short", day: "numeric", month: "short" },
	weekday: { weekday: "long" },
	longDay: { weekday: "long", day: "numeric", month: "long" },
} satisfies Record<string, Intl.DateTimeFormatOptions>;

type Style = keyof typeof STYLES;

const KEPT_FORMATTERS = 64;

const kept = new Map<string, Intl.DateTimeFormat>();

function formatterOf(style: Style, timeZone: string): Intl.DateTimeFormat {
	const locale = Intl.DateTimeFormat().resolvedOptions().locale;
	const key = `${locale}\n${timeZone}\n${style}`;
	const found = kept.get(key);
	if (found) return found;
	const made = new Intl.DateTimeFormat(undefined, {
		...STYLES[style],
		timeZone,
	});
	if (kept.size >= KEPT_FORMATTERS) {
		for (const oldest of kept.keys()) {
			kept.delete(oldest);
			break;
		}
	}
	kept.set(key, made);
	return made;
}

function zoned(at: Instant, style: Style, timeZone: string): string {
	return formatterOf(style, timeZone).format(at);
}

export function formatTime(
	at: Instant,
	timeZone: string = localZone(),
): string {
	return zoned(at, "time", timeZone);
}

export function formatDateTime(
	at: Instant,
	timeZone: string = localZone(),
): string {
	return zoned(at, "dateTime", timeZone);
}

export function formatDayTime(
	at: Instant,
	timeZone: string = localZone(),
): string {
	return zoned(at, "dayTime", timeZone);
}

export function formatDay(at: Instant, timeZone: string = localZone()): string {
	return zoned(at, "day", timeZone);
}

export function formatWeekdayDate(
	at: Instant,
	timeZone: string = localZone(),
): string {
	return zoned(at, "weekdayDate", timeZone);
}

export function formatWeekday(
	at: Instant,
	timeZone: string = localZone(),
): string {
	return zoned(at, "weekday", timeZone);
}

export function formatLongDay(
	at: Instant,
	timeZone: string = localZone(),
): string {
	return zoned(at, "longDay", timeZone);
}

let keptRelative: Intl.RelativeTimeFormat | undefined;

export function formatRelative(at: Instant, now: Instant): string {
	const abs = Math.abs(at - now);
	if (abs < MINUTE_MS) return "just now";
	keptRelative ??= new Intl.RelativeTimeFormat("en", { numeric: "auto" });
	const relative = keptRelative;
	if (abs >= 365 * DAY_MS) {
		return relative.format(differenceInCalendarYears(at, now), "year");
	}
	if (abs >= 30 * DAY_MS) {
		return relative.format(differenceInCalendarMonths(at, now), "month");
	}
	if (abs >= DAY_MS) {
		return relative.format(differenceInCalendarDays(at, now), "day");
	}
	if (abs >= HOUR_MS) {
		return relative.format(differenceInHours(at, now), "hour");
	}
	return relative.format(differenceInMinutes(at, now), "minute");
}

export function formatUtc(at: Instant): string {
	const text = format(at, "d MMM yyyy, HH:mm", {
		in: tz("UTC"),
		locale: enGB,
	});
	return `${text} UTC`;
}

export function formatClock(
	at: Instant,
	now: Instant,
	timeZone: string,
): string {
	const options = { in: tz(timeZone), locale: enGB };
	const time = format(at, "HH:mm", options);
	if (at - now < DAY_MS) return time;
	return `${format(at, "EEE d MMM", options)} at ${time}`;
}

export function hoverTime(
	at: Instant,
	options?: { zone?: string; device?: string | null },
): string {
	const parts = [formatUtc(at)];
	const zoneName = options?.zone;
	if (zoneName && zoneName !== localZone()) {
		const shown = wall(at, zoneName);
		const time = `${String(shown.hour).padStart(2, "0")}:${String(shown.minute).padStart(2, "0")}`;
		parts.push(`${time} in ${zoneName}`);
	}
	const device = options?.device?.trim();
	if (device) parts.push(`Runs on ${device}`);
	return parts.join(". ");
}
