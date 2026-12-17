import { describe, expect, test } from "bun:test";
import { HOUR_MS, MINUTE_MS } from "@nightshift/time";
import { utc } from "@nightshift/time/testing";
import {
	cleanerHours,
	factAt,
	forecastHours,
	type GridPoint,
	pickStart,
} from "./cleaner-hours";

const ZONE = "Europe/Amsterdam";
const MIDNIGHT = utc(2026, 11, 2, 23);

function day(shares: number[], start = MIDNIGHT): GridPoint[] {
	return shares.flatMap((share, hour) =>
		[0, 15, 30, 45].map((minute) => ({
			at: start + hour * HOUR_MS + minute * MINUTE_MS,
			sun: share / 4,
			wind: share - share / 4,
		})),
	);
}

const SHARES = Array.from({ length: 24 }, (_, hour) => hour);

describe("cleanerHours", () => {
	test("the 8 hours with the highest share of a day are cleaner", () => {
		const hours = cleanerHours(day(SHARES), ZONE);
		expect(hours).toHaveLength(24);
		expect(
			hours.filter((hour) => hour.cleaner).map((hour) => hour.share),
		).toEqual([16, 17, 18, 19, 20, 21, 22, 23]);
	});

	test("an hour that ties with the eighth is cleaner too", () => {
		const shares = [...SHARES];
		shares[0] = 16;
		const cleaner = cleanerHours(day(shares), ZONE).filter((h) => h.cleaner);
		expect(cleaner).toHaveLength(9);
	});

	test("the four points of an hour count as their average, sun and wind apart", () => {
		const points = day([10]).map((point, index) => ({
			...point,
			sun: index * 2,
			wind: index * 8,
		}));
		const hours = cleanerHours(
			[...points, ...day(SHARES.slice(1), MIDNIGHT + HOUR_MS)],
			ZONE,
		);
		expect(hours[0]).toMatchObject({ share: 15, sun: 3, wind: 12 });
	});

	test("a day with fewer than 12 hours is not known", () => {
		expect(cleanerHours(day(SHARES.slice(0, 11)), ZONE)).toEqual([]);
	});

	test("each local day ranks its own hours", () => {
		const next = MIDNIGHT + 24 * HOUR_MS;
		const hours = cleanerHours(
			[
				...day(SHARES),
				...day(
					SHARES.map((s) => s + 100),
					next,
				),
			],
			ZONE,
		);
		expect(hours.filter((hour) => hour.cleaner)).toHaveLength(16);
	});
});

describe("factAt", () => {
	const hours = cleanerHours(day(SHARES), ZONE);

	test("names the share of the hour and whether it is cleaner", () => {
		expect(factAt(hours, MIDNIGHT + 20 * HOUR_MS + 5 * MINUTE_MS)).toEqual({
			share: 20,
			cleaner: true,
		});
		expect(factAt(hours, MIDNIGHT + 3 * HOUR_MS)).toEqual({
			share: 3,
			cleaner: false,
		});
	});

	test("an hour without a forecast is not known", () => {
		expect(factAt(hours, MIDNIGHT - HOUR_MS)).toBeNull();
	});
});

describe("pickStart", () => {
	const forecastOf = (shares: number[]) =>
		cleanerHours(day(shares), ZONE).map(({ at, share }) => ({
			at,
			share,
			source: "forecast" as const,
		}));
	const hours = forecastOf(SHARES);

	test("picks the hour with the highest share in the wait", () => {
		const due = MIDNIGHT + 10 * HOUR_MS;
		expect(pickStart(hours, due, due + 6 * HOUR_MS)).toEqual({
			at: MIDNIGHT + 16 * HOUR_MS,
			share: 16,
			source: "forecast",
			now: false,
		});
	});

	test("starts at once when the due hour is the best", () => {
		const falling = forecastOf([...SHARES].reverse());
		const due = MIDNIGHT + 20 * MINUTE_MS;
		expect(pickStart(falling, due, due + 6 * HOUR_MS)).toMatchObject({
			at: due,
			now: true,
		});
	});

	test("takes the earliest hour on a tie", () => {
		const flat = forecastOf(Array(24).fill(30));
		expect(
			pickStart(flat, MIDNIGHT + HOUR_MS, MIDNIGHT + 5 * HOUR_MS)?.at,
		).toBe(MIDNIGHT + HOUR_MS);
	});

	test("no known hour in the wait gives no pick", () => {
		const after = MIDNIGHT + 30 * HOUR_MS;
		expect(pickStart(hours, after, after + HOUR_MS)).toBeNull();
	});
});

test("a grid country is two lower-case letters, and only a grid country asks the forecast", async () => {
	const asked: string[] = [];
	const points = async (country: string) => {
		asked.push(country);
		return country === "nl" ? [] : null;
	};
	const at = (country: string | null) =>
		forecastHours({ country, timeZone: ZONE }, points);
	expect(await at("nl")).toEqual({ country: "nl", hours: [] });
	expect(await at("de")).toBeNull();
	expect(await at("NL")).toBeNull();
	expect(await at("nld")).toBeNull();
	expect(await at(null)).toBeNull();
	expect(asked).toEqual(["nl", "de"]);
});
