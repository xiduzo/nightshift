import { describe, expect, test } from "bun:test";
import { utc } from "./clock";
import { tickTimes } from "./testing/tick-times";
import { clockTicks, msToNextTick, TICK_MARGIN_MS } from "./ticks";

const TICK_MS = 30_000;
const MINUTE = utc(2026, 9, 16, 22);

describe("the time to the next tick", () => {
	test("aims just after the next half minute of the clock, from any second", () => {
		expect(msToNextTick(MINUTE - 17_000, TICK_MS)).toBe(
			17_000 + TICK_MARGIN_MS,
		);
		expect(msToNextTick(MINUTE + 1, TICK_MS)).toBe(29_999 + TICK_MARGIN_MS);
		expect(msToNextTick(MINUTE + 30_000 - 1, TICK_MS)).toBe(1 + TICK_MARGIN_MS);
	});

	test("on the tick itself it aims at the next tick, never at now", () => {
		expect(msToNextTick(MINUTE, TICK_MS)).toBe(TICK_MS + TICK_MARGIN_MS);
	});

	test("is never shorter than its margin and never longer than a tick and the margin", () => {
		for (let ms = -2 * TICK_MS; ms <= 2 * TICK_MS; ms += 7) {
			const wait = msToNextTick(MINUTE + ms, TICK_MS);
			expect(wait).toBeGreaterThan(TICK_MARGIN_MS);
			expect(wait).toBeLessThanOrEqual(TICK_MS + TICK_MARGIN_MS);
		}
		expect(msToNextTick(-1, TICK_MS)).toBe(1 + TICK_MARGIN_MS);
	});

	test("a short tick keeps a margin of a tenth of the tick", () => {
		expect(msToNextTick(1_000, 5)).toBe(5.5);
	});
});

describe("ticks on the clock", () => {
	const none = async () => {};

	test("each ring comes just after a multiple of the tick, from any start", async () => {
		const times = tickTimes(MINUTE - 17_000);
		const rings: number[] = [];
		const stop = clockTicks({
			tickMs: TICK_MS,
			clock: times.clock,
			timer: times.timer,
			ring: () => rings.push(times.clock()),
		});
		await times.runTo(MINUTE + 61_000, none);
		stop();
		expect(rings).toEqual([
			MINUTE + TICK_MARGIN_MS,
			MINUTE + 30_000 + TICK_MARGIN_MS,
			MINUTE + 60_000 + TICK_MARGIN_MS,
		]);
	});

	test("one timer waits at a time, and a stop leaves none", async () => {
		const times = tickTimes(MINUTE + 3);
		let rings = 0;
		const stop = clockTicks({
			tickMs: TICK_MS,
			clock: times.clock,
			timer: times.timer,
			ring: () => rings++,
		});
		await times.runTo(MINUTE + 5 * TICK_MS, none);
		expect(times.timers()).toBe(1);
		stop();
		expect(times.timers()).toBe(0);
		expect(rings).toBe(4);
	});
});
