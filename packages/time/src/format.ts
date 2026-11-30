import { tz } from "@date-fns/tz";
import { format, intlFormat, intlFormatDistance } from "date-fns";
import { enGB } from "date-fns/locale/en-GB";

import {
	DAY_MS,
	HOUR_MS,
	type Instant,
	localZone,
	MINUTE_MS,
	wall,
} from "./clock";

function zoned(
	at: Instant,
	options: Intl.DateTimeFormatOptions,
	timeZone: string,
): string {
	return intlFormat(at, { ...options, timeZone });
}

export function formatTime(
	at: Instant,
	timeZone: string = localZone(),
): string {
	return zoned(at, { timeStyle: "short" }, timeZone);
}

export function formatDateTime(
	at: Instant,
	timeZone: string = localZone(),
): string {
	return zoned(at, { dateStyle: "medium", timeStyle: "short" }, timeZone);
}

export function formatDayTime(
	at: Instant,
	timeZone: string = localZone(),
): string {
	return zoned(
		at,
		{
			weekday: "short",
			day: "numeric",
			month: "short",
			hour: "2-digit",
			minute: "2-digit",
		},
		timeZone,
	);
}

export function formatDay(at: Instant, timeZone: string = localZone()): string {
	return zoned(at, { day: "numeric", month: "short" }, timeZone);
}

export function formatWeekdayDate(
	at: Instant,
	timeZone: string = localZone(),
): string {
	return zoned(
		at,
		{ weekday: "short", day: "numeric", month: "short" },
		timeZone,
	);
}

export function formatWeekday(
	at: Instant,
	timeZone: string = localZone(),
): string {
	return zoned(at, { weekday: "long" }, timeZone);
}

export function formatLongDay(
	at: Instant,
	timeZone: string = localZone(),
): string {
	return zoned(
		at,
		{ weekday: "long", day: "numeric", month: "long" },
		timeZone,
	);
}

export function formatRelative(at: Instant, now: Instant): string {
	const abs = Math.abs(at - now);
	if (abs < MINUTE_MS) return "just now";
	const unit =
		abs >= 365 * DAY_MS
			? "year"
			: abs >= 30 * DAY_MS
				? "month"
				: abs >= DAY_MS
					? "day"
					: abs >= HOUR_MS
						? "hour"
						: "minute";
	return intlFormatDistance(at, now, { unit, locale: "en", numeric: "auto" });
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
