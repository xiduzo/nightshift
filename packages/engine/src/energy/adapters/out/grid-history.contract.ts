import { describe, expect, test } from "bun:test";
import { HOUR_MS } from "@nightshift/time";
import type { GridHistory } from "../../application/ports";
import type { GridPoint } from "../../domain/cleaner-hours";

export type GridHistoryUnderTest = (
	byCountry: Record<string, GridPoint[]>,
) => GridHistory;

const NIGHT = 1_733_796_000_000;
const DAY_BEFORE = 1_733_702_400_000;
const DAY_AFTER = 1_733_875_200_000;

const PAST: GridPoint[] = [
	{ at: NIGHT, sun: 0, wind: 40 },
	{ at: NIGHT + HOUR_MS, sun: 0, wind: 42 },
];

export function gridHistoryContract(
	name: string,
	make: GridHistoryUnderTest,
): void {
	describe(`GridHistory contract: ${name}`, () => {
		test("gives the past points of a country in a window", async () => {
			const history = make({ nl: PAST });
			expect(await history.points("nl", DAY_BEFORE, DAY_AFTER)).toEqual(PAST);
		});

		test("a country it does not know has no past", async () => {
			const history = make({ nl: PAST });
			expect(await history.points("jp", DAY_BEFORE, DAY_AFTER)).toBeNull();
		});
	});
}
