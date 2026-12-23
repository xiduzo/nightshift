import { expect, test } from "bun:test";
import { HOUR_MS } from "@nightshift/time";
import { utc } from "@nightshift/time/testing";
import { inMemoryComputerPlace } from "../adapters/out/in-memory-computer-place";
import { inMemoryGridHistory } from "../adapters/out/in-memory-grid-history";
import { usualTables } from "../domain/usual-hours";
import { AMSTERDAM } from "../test-support";
import { readUsualHours } from "./read-usual-hours";

const history = inMemoryGridHistory({
	nl: [2019, 2024].map((year) => ({
		at: utc(year, 11, 15, 2),
		sun: 0,
		wind: year === 2019 ? 20 : 40,
	})),
});

test("each hour gets the usual share of the same hour, in the ten years before its date", async () => {
	const place = inMemoryComputerPlace({ country: "nl", timeZone: AMSTERDAM });
	const tonight = utc(2026, 11, 17, 2);
	const usual = await readUsualHours(
		{ history, place },
		usualTables(),
	)({
		at: [tonight, tonight + HOUR_MS],
	});
	expect(usual).toEqual({
		years: { first: 2019, last: 2024 },
		usual: [{ usual: 40, low: 20, high: 40 }, null],
	});
});

test("without a country or a past, there is no usual share", async () => {
	for (const country of [null, "de"]) {
		const place = inMemoryComputerPlace({ country, timeZone: AMSTERDAM });
		expect(
			await readUsualHours(
				{ history, place },
				usualTables(),
			)({ at: [utc(2026, 11, 16, 12)] }),
		).toBeNull();
	}
});
