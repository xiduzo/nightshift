import { describe, expect, test } from "bun:test";
import { isTimeZone } from "@nightshift/time";
import type { ComputerPlace } from "../../application/ports";

export type ComputerPlaceUnderTest = (country: string | null) => ComputerPlace;

export function computerPlaceContract(
	name: string,
	make: ComputerPlaceUnderTest,
): void {
	describe(`ComputerPlace contract: ${name}`, () => {
		test("names the country this computer is set to", () => {
			expect(make("nl").here().country).toBe("nl");
			expect(make(null).here().country).toBeNull();
		});

		test("names a time zone", () => {
			expect(isTimeZone(make("nl").here().timeZone)).toBe(true);
		});
	});
}
