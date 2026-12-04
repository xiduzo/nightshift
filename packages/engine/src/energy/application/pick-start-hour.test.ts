import { describe, expect, test } from "bun:test";
import { HOUR_MS } from "@nightshift/time";
import { inMemoryComputerPlace } from "../adapters/out/in-memory-computer-place";
import { inMemoryGridForecast } from "../adapters/out/in-memory-grid-forecast";
import { AMSTERDAM, forecastDay, MIDNIGHT, RISING } from "../test-support";
import { pickStartHour } from "./pick-start-hour";

const forecast = inMemoryGridForecast({ nl: forecastDay(RISING) });
const place = inMemoryComputerPlace({ country: "nl", timeZone: AMSTERDAM });
const due = MIDNIGHT + 10 * HOUR_MS;

describe("pickStartHour", () => {
	test("picks the hour with the most sun and wind in the wait", async () => {
		expect(
			await pickStartHour({ forecast, place })({
				due,
				waitUntil: due + 6 * HOUR_MS,
			}),
		).toEqual({
			at: MIDNIGHT + 16 * HOUR_MS,
			share: 16,
			cleaner: true,
			now: false,
		});
	});

	test("without a country or a forecast there is no wait", async () => {
		const wait = { due, waitUntil: due + HOUR_MS };
		for (const country of [null, "jp", "Netherlands"]) {
			const elsewhere = inMemoryComputerPlace({ country, timeZone: AMSTERDAM });
			expect(
				await pickStartHour({ forecast, place: elsewhere })(wait),
			).toBeNull();
		}
	});

	test("a wait that ends before it starts asks no forecast", async () => {
		const quiet = inMemoryGridForecast({ nl: forecastDay(RISING) });
		expect(
			await pickStartHour({ forecast: quiet, place })({
				due,
				waitUntil: due,
			}),
		).toBeNull();
		expect(quiet.asked).toEqual([]);
	});
});
