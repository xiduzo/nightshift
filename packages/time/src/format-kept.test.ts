import { afterEach, describe, expect, test } from "bun:test";
import { intlFormat, intlFormatDistance } from "date-fns";

import { DAY_MS, HOUR_MS, MINUTE_MS, parseInstant } from "./clock";
import {
	formatDateTime,
	formatDay,
	formatDayTime,
	formatLongDay,
	formatRelative,
	formatTime,
	formatWeekday,
	formatWeekdayDate,
} from "./format";

type Kept = (at: number, timeZone?: string) => string;

const STYLES: [Kept, Intl.DateTimeFormatOptions][] = [
	[formatTime, { timeStyle: "short" }],
	[formatDateTime, { dateStyle: "medium", timeStyle: "short" }],
	[
		formatDayTime,
		{
			weekday: "short",
			day: "numeric",
			month: "short",
			hour: "2-digit",
			minute: "2-digit",
		},
	],
	[formatDay, { day: "numeric", month: "short" }],
	[formatWeekdayDate, { weekday: "short", day: "numeric", month: "short" }],
	[formatWeekday, { weekday: "long" }],
	[formatLongDay, { weekday: "long", day: "numeric", month: "long" }],
];

const start = parseInstant("2026-01-01T00:00:00.000Z");
const year = Array.from({ length: 1200 }, (_, n) => start + n * 7.3 * HOUR_MS);
const springForward = parseInstant("2026-03-29T01:00:00.000Z");
const fallBack = parseInstant("2026-10-25T01:00:00.000Z");
const aroundTheChange = [springForward, fallBack].flatMap((change) =>
	Array.from({ length: 240 }, (_, n) => change + (n - 120) * MINUTE_MS),
);
const instants = [...year, ...aroundTheChange];

function freshLocal(at: number, options: Intl.DateTimeFormatOptions): string {
	const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
	return intlFormat(at, { ...options, timeZone });
}

function differences(timeZone?: string): string[] {
	const wrong: string[] = [];
	for (const [kept, options] of STYLES) {
		for (const at of instants) {
			const shown = kept(at, timeZone);
			const fresh = timeZone
				? intlFormat(at, { ...options, timeZone })
				: freshLocal(at, options);
			if (shown !== fresh) wrong.push(`${shown} is not ${fresh}`);
		}
	}
	return wrong;
}

const zoneAtStart = process.env.TZ;
const RealDateTimeFormat = Intl.DateTimeFormat;

afterEach(() => {
	if (zoneAtStart === undefined) delete process.env.TZ;
	else process.env.TZ = zoneAtStart;
	Intl.DateTimeFormat = RealDateTimeFormat;
});

function useLocale(locale: string) {
	function withLocale(
		locales?: Intl.LocalesArgument,
		options?: Intl.DateTimeFormatOptions,
	) {
		return new RealDateTimeFormat(locales ?? locale, options);
	}
	Intl.DateTimeFormat = Object.assign(
		withLocale,
		RealDateTimeFormat,
	) as typeof Intl.DateTimeFormat;
}

describe("a kept formatter writes what a new formatter writes", () => {
	test("for each style, in zones with and without summer time", () => {
		for (const timeZone of [
			"Europe/Amsterdam",
			"America/New_York",
			"Australia/Lord_Howe",
			"Asia/Kolkata",
			"UTC",
		]) {
			expect(differences(timeZone)).toEqual([]);
		}
	});

	test("across the hour that summer time skips and the hour it repeats", () => {
		expect(formatTime(springForward - MINUTE_MS, "Europe/Amsterdam")).toBe(
			intlFormat(springForward - MINUTE_MS, {
				timeStyle: "short",
				timeZone: "Europe/Amsterdam",
			}),
		);
		const before = formatTime(springForward - MINUTE_MS, "Europe/Amsterdam");
		const after = formatTime(springForward, "Europe/Amsterdam");
		expect(before).toContain("1:59");
		expect(after).toContain("3:00");
		expect(formatTime(fallBack - MINUTE_MS, "Europe/Amsterdam")).toContain(
			"2:59",
		);
		expect(formatTime(fallBack, "Europe/Amsterdam")).toContain("2:00");
	});

	test("when the time zone of the computer changes", () => {
		process.env.TZ = "Europe/Amsterdam";
		expect(differences()).toEqual([]);
		const inAmsterdam = formatTime(start);
		process.env.TZ = "Asia/Tokyo";
		expect(differences()).toEqual([]);
		expect(formatTime(start)).not.toBe(inAmsterdam);
		process.env.TZ = "Europe/Amsterdam";
		expect(formatTime(start)).toBe(inAmsterdam);
	});

	test("when the language of the computer changes", () => {
		useLocale("en-US");
		expect(differences("Europe/Amsterdam")).toEqual([]);
		const american = formatDateTime(start, "Europe/Amsterdam");
		useLocale("nl-NL");
		expect(differences("Europe/Amsterdam")).toEqual([]);
		expect(formatDateTime(start, "Europe/Amsterdam")).not.toBe(american);
		useLocale("en-US");
		expect(formatDateTime(start, "Europe/Amsterdam")).toBe(american);
	});

	test("after more zones than it keeps", () => {
		const zones = Intl.supportedValuesOf("timeZone");
		expect(zones.length).toBeGreaterThan(200);
		const wrong: string[] = [];
		for (const round of [1, 2]) {
			for (const timeZone of zones) {
				for (const [kept, options] of STYLES) {
					const at = start + round * 100 * DAY_MS;
					const shown = kept(at, timeZone);
					const fresh = intlFormat(at, { ...options, timeZone });
					if (shown !== fresh) wrong.push(`${shown} is not ${fresh}`);
				}
			}
		}
		expect(wrong).toEqual([]);
	});
});

describe("a relative time from the kept formatter", () => {
	const unitOf = (abs: number) =>
		abs >= 365 * DAY_MS
			? "year"
			: abs >= 30 * DAY_MS
				? "month"
				: abs >= DAY_MS
					? "day"
					: abs >= HOUR_MS
						? "hour"
						: "minute";

	function differencesFrom(now: number): string[] {
		const wrong: string[] = [];
		const spans = [
			...Array.from({ length: 600 }, (_, n) => MINUTE_MS + n * 7 * MINUTE_MS),
			...Array.from({ length: 600 }, (_, n) => DAY_MS - HOUR_MS + n * HOUR_MS),
			...Array.from({ length: 800 }, (_, n) => 25 * DAY_MS + n * 17 * HOUR_MS),
		];
		for (const span of spans) {
			for (const at of [now - span, now + span]) {
				const shown = formatRelative(at, now);
				const fresh = intlFormatDistance(at, now, {
					unit: unitOf(span),
					locale: "en",
					numeric: "auto",
				});
				if (shown !== fresh) wrong.push(`${shown} is not ${fresh}`);
			}
		}
		return wrong;
	}

	test("is the text of a new formatter, for minutes up to years", () => {
		for (const now of [start, springForward, fallBack + 3 * HOUR_MS]) {
			expect(differencesFrom(now)).toEqual([]);
		}
	});

	test("counts calendar days in the time zone of the computer, also after a change", () => {
		const now = parseInstant("2026-06-10T00:30:00.000Z");
		const at = now - 25 * HOUR_MS;
		process.env.TZ = "UTC";
		expect(differencesFrom(now)).toEqual([]);
		expect(formatRelative(at, now)).toBe("2 days ago");
		process.env.TZ = "Asia/Tokyo";
		expect(differencesFrom(now)).toEqual([]);
		expect(formatRelative(at, now)).toBe("yesterday");
	});
});
