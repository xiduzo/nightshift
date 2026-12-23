import { describe, expect, test } from "bun:test";
import { HOUR_MS } from "@nightshift/time";
import { utc } from "@nightshift/time/testing";
import type { GridPoint } from "./cleaner-hours";
import {
	KEPT_USUAL_TABLES,
	pastWindows,
	pastYearsOf,
	usualByHour,
	usualHoursAt,
	usualTables,
} from "./usual-hours";

const ZONE = "Europe/Amsterdam";

describe("pastWindows", () => {
	test("the same half of the month in each of the ten years before", () => {
		const windows = pastWindows(utc(2026, 11, 16, 12), ZONE);
		expect(windows.map((each) => each.year)).toEqual([
			2016, 2017, 2018, 2019, 2020, 2021, 2022, 2023, 2024, 2025,
		]);
		expect(windows[0]).toEqual({
			year: 2016,
			from: utc(2016, 11, 14, 23),
			until: utc(2017, 0, 1, 23),
		});
	});
});

describe("usualByHour", () => {
	test("the usual share of an hour is the middle one, with most nights between low and high", () => {
		const start = utc(2025, 11, 10, 2);
		const points = Array.from({ length: 11 }, (_, day) => ({
			at: start + day * 24 * HOUR_MS,
			sun: 0,
			wind: day * 10,
		}));
		const usual = usualByHour(points, ZONE);
		expect(usual[3]).toEqual({ usual: 50, low: 10, high: 90 });
		expect(usual[4]).toBeNull();
	});
});

test("the past years name the first and the last year with data", () => {
	expect(pastYearsOf([2019, 2016, 2025])).toEqual({ first: 2016, last: 2025 });
	expect(pastYearsOf([])).toBeNull();
});

const QUARTER_MS = HOUR_MS / 4;
const NL = { country: "nl", timeZone: ZONE };

function shareAt(at: number): GridPoint {
	const turn = at / QUARTER_MS;
	return {
		at,
		sun: 30 + 29.7 * Math.sin(turn / 13.1),
		wind: 20 + 19.3 * Math.cos(turn / 7.3),
	};
}

async function eachQuarter(_country: string, from: number, until: number) {
	const points: GridPoint[] = [];
	for (let at = from; at < until; at += QUARTER_MS) points.push(shareAt(at));
	return points;
}

function dayFrom(start: number): number[] {
	return Array.from({ length: 30 }, (_, hour) => start + hour * HOUR_MS);
}

const SUMMER_TIME_FROM = utc(2026, 2, 29, 1);
const SUMMER_TIME_UNTIL = utc(2026, 9, 25, 1);

function amsterdamHourIn2026(at: number): number {
	const ahead = at >= SUMMER_TIME_FROM && at < SUMMER_TIME_UNTIL ? 2 : 1;
	return Math.floor(at / HOUR_MS + ahead) % 24;
}

async function computedFromThePoints(at: readonly number[]) {
	const windows = pastWindows(at[0] as number, ZONE);
	const points = (
		await Promise.all(
			windows.map((window) => eachQuarter("nl", window.from, window.until)),
		)
	).flat();
	const byHour = usualByHour(points, ZONE);
	return {
		years: { first: windows[0]?.year, last: windows.at(-1)?.year },
		usual: at.map((each) => byHour[amsterdamHourIn2026(each)]),
	};
}

describe("usualHoursAt with kept tables", () => {
	test("gives the same numbers at the first read and at the next, across the start and the end of summer time", async () => {
		for (const start of [utc(2026, 2, 28, 11), utc(2026, 9, 24, 10)]) {
			const tables = usualTables();
			const at = dayFrom(start);
			const first = await usualHoursAt(NL, at, eachQuarter, tables);
			const next = await usualHoursAt(NL, at, eachQuarter, tables);
			expect(first).toEqual((await computedFromThePoints(at)) as never);
			expect(next).toEqual(first);
		}
	});

	test("a read in the next half of the month takes its own windows", async () => {
		const tables = usualTables();
		const before = dayFrom(utc(2026, 5, 15, 9));
		const after = dayFrom(utc(2026, 5, 15, 23));
		const first = await usualHoursAt(NL, before, eachQuarter, tables);
		const second = await usualHoursAt(NL, after, eachQuarter, tables);
		expect(first).toEqual((await computedFromThePoints(before)) as never);
		expect(second).toEqual((await computedFromThePoints(after)) as never);
		expect(second?.usual[0]).not.toEqual(first?.usual[14]);
		expect(await usualHoursAt(NL, before, eachQuarter, tables)).toEqual(first);
	});

	test("another country and another time zone take their own table", async () => {
		const tables = usualTables();
		const at = dayFrom(utc(2026, 5, 10, 9));
		const twice = async (country: string) =>
			(await eachQuarter(country, utc(2020, 5, 2, 0), utc(2020, 5, 9, 0))).map(
				(point) => ({ ...point, wind: country === "de" ? 1 : point.wind }),
			);
		const nl = await usualHoursAt(NL, at, twice, tables);
		const de = await usualHoursAt({ ...NL, country: "de" }, at, twice, tables);
		const utcZone = await usualHoursAt(
			{ ...NL, timeZone: "UTC" },
			at,
			twice,
			tables,
		);
		expect(de).toEqual(
			await usualHoursAt({ ...NL, country: "de" }, at, twice, usualTables()),
		);
		expect(de?.usual[0]).not.toEqual(nl?.usual[0]);
		expect(utcZone).toEqual(
			await usualHoursAt({ ...NL, timeZone: "UTC" }, at, twice, usualTables()),
		);
	});

	test("a year that did not answer is asked again at the next read", async () => {
		const tables = usualTables();
		const at = dayFrom(utc(2026, 5, 10, 9));
		let down = true;
		const points = async (country: string, from: number, until: number) =>
			down && from < utc(2020, 0, 1, 0)
				? null
				: eachQuarter(country, from, until);
		expect((await usualHoursAt(NL, at, points, tables))?.years).toEqual({
			first: 2020,
			last: 2025,
		});
		down = false;
		expect(await usualHoursAt(NL, at, points, tables)).toEqual(
			(await computedFromThePoints(at)) as never,
		);
	});

	test("more places than the tables hold still get their own numbers", async () => {
		const tables = usualTables();
		const at = dayFrom(utc(2026, 5, 10, 9));
		const countries = Array.from(
			{ length: KEPT_USUAL_TABLES + 3 },
			(_, index) => `c${index}`,
		);
		const points = async (country: string, from: number, until: number) =>
			(await eachQuarter(country, from, from + (until - from) / 40)).map(
				(point) => ({ ...point, sun: Number(country.slice(1)) }),
			);
		for (const round of [1, 2]) {
			for (const country of countries) {
				const usual = await usualHoursAt(
					{ ...NL, country },
					at,
					points,
					tables,
				);
				expect([round, usual]).toEqual([
					round,
					await usualHoursAt({ ...NL, country }, at, points, usualTables()),
				]);
			}
		}
		expect(tables.size).toBe(KEPT_USUAL_TABLES);
	});
});
