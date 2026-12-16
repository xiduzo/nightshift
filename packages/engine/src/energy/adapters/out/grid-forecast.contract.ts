import { describe, expect, test } from "bun:test";
import { MINUTE_MS } from "@nightshift/time";
import type { GridForecast } from "../../application/ports";
import type { GridPoint } from "../../domain/cleaner-hours";

export type GridForecastUnderTest = (
	byCountry: Record<string, GridPoint[]>,
) => GridForecast;

const MIDNIGHT_IN_AMSTERDAM = 1_796_252_400_000;

const NIGHT: GridPoint[] = [
	{ at: MIDNIGHT_IN_AMSTERDAM, sun: 2.5, wind: 10 },
	{ at: MIDNIGHT_IN_AMSTERDAM + 15 * MINUTE_MS, sun: 3, wind: 10 },
];

export function gridForecastContract(
	name: string,
	make: GridForecastUnderTest,
): void {
	describe(`GridForecast contract: ${name}`, () => {
		test("gives the points of a country it knows", async () => {
			expect(await make({ nl: NIGHT }).points("nl")).toEqual(NIGHT);
		});

		test("a country it does not know has no forecast", async () => {
			expect(await make({ nl: NIGHT }).points("jp")).toBeNull();
		});
	});
}
