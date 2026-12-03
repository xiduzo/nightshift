import { describe, expect, test } from "bun:test";
import { HOUR_MS } from "@nightshift/time";
import { inMemoryGridForecast } from "../adapters/out/in-memory-grid-forecast";
import { AMSTERDAM, forecastDay, MIDNIGHT, RISING } from "../test-support";
import { readHourFact } from "./read-hour-fact";

const forecast = inMemoryGridForecast({ nl: forecastDay(RISING) });

describe("readHourFact", () => {
	test("names the country, the share and whether the hour is cleaner", async () => {
		expect(
			await readHourFact({ forecast })({
				country: "nl",
				timeZone: AMSTERDAM,
				at: MIDNIGHT + 21 * HOUR_MS,
			}),
		).toEqual({ country: "nl", share: 21, cleaner: true });
	});

	test("an hour outside the forecast is not known", async () => {
		expect(
			await readHourFact({ forecast })({
				country: "nl",
				timeZone: AMSTERDAM,
				at: MIDNIGHT + 30 * HOUR_MS,
			}),
		).toBeNull();
	});

	test("a computer without a country is not known", async () => {
		expect(
			await readHourFact({ forecast })({
				country: null,
				timeZone: AMSTERDAM,
				at: MIDNIGHT,
			}),
		).toBeNull();
	});
});
