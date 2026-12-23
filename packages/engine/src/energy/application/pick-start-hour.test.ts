import { describe, expect, test } from "bun:test";
import { HOUR_MS } from "@nightshift/time";
import { utc } from "@nightshift/time/testing";
import { inMemoryComputerPlace } from "../adapters/out/in-memory-computer-place";
import { inMemoryGridForecast } from "../adapters/out/in-memory-grid-forecast";
import { inMemoryGridHistory } from "../adapters/out/in-memory-grid-history";
import { usualTables } from "../domain/usual-hours";
import { AMSTERDAM, forecastDay, MIDNIGHT, RISING } from "../test-support";
import { pickStartHour } from "./pick-start-hour";

const forecast = inMemoryGridForecast({ nl: forecastDay(RISING) });
const place = inMemoryComputerPlace({ country: "nl", timeZone: AMSTERDAM });
const due = MIDNIGHT + 10 * HOUR_MS;

function pastNights(windAtThree: number) {
	return inMemoryGridHistory({
		nl: [2019, 2024].map((year) => ({
			at: utc(year, 11, 3, 2),
			sun: 0,
			wind: windAtThree,
		})),
	});
}

describe("pickStartHour", () => {
	test("picks the hour with the most sun and wind in the wait", async () => {
		expect(
			await pickStartHour(
				{ forecast, history: pastNights(90), place },
				usualTables(),
			)({
				due,
				waitUntil: due + 6 * HOUR_MS,
			}),
		).toEqual({
			at: MIDNIGHT + 16 * HOUR_MS,
			share: 16,
			source: "forecast",
			now: false,
		});
	});

	test("an hour without a forecast counts with its usual share of past years", async () => {
		const late = MIDNIGHT + 20 * HOUR_MS;
		const wait = { due: late, waitUntil: late + 10 * HOUR_MS };
		expect(
			await pickStartHour(
				{ forecast, history: pastNights(40), place },
				usualTables(),
			)(wait),
		).toEqual({
			at: MIDNIGHT + 27 * HOUR_MS,
			share: 40,
			source: "usual",
			now: false,
		});
		expect(
			await pickStartHour(
				{ forecast, history: pastNights(10), place },
				usualTables(),
			)(wait),
		).toEqual({
			at: MIDNIGHT + 23 * HOUR_MS,
			share: 23,
			source: "forecast",
			now: false,
		});
	});

	test("without a forecast, the past years alone pick the hour", async () => {
		const empty = inMemoryGridForecast({});
		const ahead = MIDNIGHT + 48 * HOUR_MS;
		expect(
			await pickStartHour(
				{ forecast: empty, history: pastNights(40), place },
				usualTables(),
			)({
				due: ahead,
				waitUntil: ahead + 6 * HOUR_MS,
			}),
		).toEqual({
			at: ahead + 3 * HOUR_MS,
			share: 40,
			source: "usual",
			now: false,
		});
	});

	test("without a country, or without a forecast and a past, there is no wait", async () => {
		const wait = { due, waitUntil: due + HOUR_MS };
		for (const country of [null, "jp", "Netherlands"]) {
			const elsewhere = inMemoryComputerPlace({ country, timeZone: AMSTERDAM });
			expect(
				await pickStartHour(
					{
						forecast,
						history: pastNights(40),
						place: elsewhere,
					},
					usualTables(),
				)(wait),
			).toBeNull();
		}
		const ahead = MIDNIGHT + 48 * HOUR_MS;
		expect(
			await pickStartHour(
				{
					forecast: inMemoryGridForecast({}),
					history: inMemoryGridHistory({}),
					place,
				},
				usualTables(),
			)({ due: ahead, waitUntil: ahead + HOUR_MS }),
		).toBeNull();
	});

	test("a wait that ends before it starts asks no forecast", async () => {
		const quiet = inMemoryGridForecast({ nl: forecastDay(RISING) });
		expect(
			await pickStartHour(
				{ forecast: quiet, history: pastNights(40), place },
				usualTables(),
			)({
				due,
				waitUntil: due,
			}),
		).toBeNull();
		expect(quiet.asked).toEqual([]);
	});
});
