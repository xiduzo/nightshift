import { expect, test } from "bun:test";
import { HOUR_MS } from "@nightshift/time";
import { inMemoryComputerPlace } from "../adapters/out/in-memory-computer-place";
import { inMemoryGridForecast } from "../adapters/out/in-memory-grid-forecast";
import { AMSTERDAM, forecastDay, MIDNIGHT, RISING } from "../test-support";
import { readCleanerHours } from "./read-cleaner-hours";

const forecast = inMemoryGridForecast({ nl: forecastDay(RISING) });

test("gives the forecast hours of a window, the hour it starts in too", async () => {
	const place = inMemoryComputerPlace({ country: "nl", timeZone: AMSTERDAM });
	const hours = await readCleanerHours({ forecast, place })({
		from: MIDNIGHT + 20 * HOUR_MS + 30 * 60_000,
		until: MIDNIGHT + 23 * HOUR_MS,
	});
	expect(hours.map((hour) => (hour.at - MIDNIGHT) / HOUR_MS)).toEqual([
		20, 21, 22,
	]);
	expect(hours.every((hour) => hour.cleaner)).toBe(true);
});

test("without a country or a forecast, there are no hours", async () => {
	const window = { from: MIDNIGHT, until: MIDNIGHT + HOUR_MS };
	for (const country of [null, "de"]) {
		const place = inMemoryComputerPlace({ country, timeZone: AMSTERDAM });
		expect(await readCleanerHours({ forecast, place })(window)).toEqual([]);
	}
});
