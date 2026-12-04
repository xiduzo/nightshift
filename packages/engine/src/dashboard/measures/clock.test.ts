import { describe, expect, test } from "bun:test";
import { dayStart, MINUTE_MS, parseInstant } from "@nightshift/time";
import { DAY_MS, dayStartsIn, keptDayStarts } from "./domain/clock";

const ZONES = [
	"Europe/Amsterdam",
	"America/New_York",
	"Asia/Kathmandu",
	"Australia/Lord_Howe",
	"Pacific/Chatham",
	"UTC",
];
const FROM = parseInstant("2026-01-01T00:00:00Z");
const STEP_MS = 37 * MINUTE_MS;
const moments = Array.from(
	{ length: Math.floor((366 * DAY_MS) / STEP_MS) },
	(_, index) => FROM + index * STEP_MS,
);
const shuffled = moments
	.map((at, index) => ({ at, key: (index * 7919) % moments.length }))
	.sort((a, b) => a.key - b.key)
	.map(({ at }) => at);

describe("the day of a moment", () => {
	for (const zone of ZONES) {
		test(`is the start of its day in ${zone}, across the clock changes`, () => {
			const dayOf = dayStartsIn(zone);
			const wrong = shuffled.filter((at) => dayOf(at) !== dayStart(at, zone));
			expect(wrong).toEqual([]);
		});
	}
});

describe("the day starts kept across requests", () => {
	test("give the start of the day in each zone, also after more zones than they keep", () => {
		const days = keptDayStarts(2);
		const wrong = [...ZONES, ...ZONES].flatMap((zone) =>
			shuffled
				.slice(0, 2_000)
				.filter((at) => days(zone)(at) !== dayStart(at, zone))
				.map((at) => ({ zone, at })),
		);
		expect(wrong).toEqual([]);
	});
});
