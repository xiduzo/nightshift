import { describe, expect, test } from "bun:test";
import { HOUR_MS } from "@nightshift/time";
import { utc } from "@nightshift/time/testing";
import { pastWindows, pastYearsOf, usualByHour } from "./usual-hours";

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
