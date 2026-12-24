import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { utc } from "@nightshift/time/testing";
import { tickTimes } from "../../test-support";
import {
	createScheduleTicker,
	DEFAULT_SCHEDULE_TICK_MS,
	msToNextScheduleTick,
	SCHEDULE_TICK_MARGIN_MS,
	type ScheduleTick,
	type ScheduleTicker,
} from "./schedule-ticker";

const TICK_MS = 30_000;
const MINUTE = utc(2026, 9, 16, 22);

function looks() {
	const open: { tick: ScheduleTick; end(error?: unknown): void }[] = [];
	let count = 0;
	return {
		get count() {
			return count;
		},
		fire(tick: ScheduleTick): Promise<void> {
			count++;
			return new Promise<void>((resolve, reject) => {
				open.push({
					tick,
					end: (error) => (error === undefined ? resolve() : reject(error)),
				});
			});
		},
		end(error?: unknown): void {
			const look = open.shift();
			if (!look) throw new Error("No look is under way.");
			look.end(error);
		},
		current(): ScheduleTick {
			const look = open[0];
			if (!look) throw new Error("No look is under way.");
			return look.tick;
		},
	};
}

const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

async function turns(): Promise<void> {
	for (let turn = 0; turn < 8; turn++) await Promise.resolve();
}

let tickers: ScheduleTicker[] = [];
afterEach(() => {
	for (const ticker of tickers) ticker.stop();
	tickers = [];
});

function ticker(
	fire: (tick: ScheduleTick) => Promise<void>,
	startedAt = MINUTE - 17_000,
) {
	const times = tickTimes(startedAt);
	const made = createScheduleTicker({
		tickMs: TICK_MS,
		clock: times.clock,
		timer: times.timer,
		fire,
	});
	tickers.push(made);
	return { scheduler: made, times };
}

function counting() {
	const at: number[] = [];
	let clock: () => number = () => 0;
	return {
		at,
		watch(times: { clock(): number }) {
			clock = times.clock;
		},
		fire: async () => {
			at.push(clock());
		},
	};
}

describe("the time to the next look", () => {
	test("looks every 30 seconds unless the engine says otherwise", () => {
		expect(DEFAULT_SCHEDULE_TICK_MS).toBe(30_000);
	});

	test("aims just after the next half minute of the clock, from any second", () => {
		expect(msToNextScheduleTick(MINUTE - 17_000, TICK_MS)).toBe(
			17_000 + SCHEDULE_TICK_MARGIN_MS,
		);
		expect(msToNextScheduleTick(MINUTE + 1, TICK_MS)).toBe(
			29_999 + SCHEDULE_TICK_MARGIN_MS,
		);
		expect(msToNextScheduleTick(MINUTE + 30_000 - 1, TICK_MS)).toBe(
			1 + SCHEDULE_TICK_MARGIN_MS,
		);
	});

	test("on the tick itself it aims at the next tick, never at now", () => {
		expect(msToNextScheduleTick(MINUTE, TICK_MS)).toBe(
			TICK_MS + SCHEDULE_TICK_MARGIN_MS,
		);
	});

	test("is never shorter than its margin and never longer than a tick and the margin", () => {
		for (let ms = -2 * TICK_MS; ms <= 2 * TICK_MS; ms += 7) {
			const wait = msToNextScheduleTick(MINUTE + ms, TICK_MS);
			expect(wait).toBeGreaterThan(SCHEDULE_TICK_MARGIN_MS);
			expect(wait).toBeLessThanOrEqual(TICK_MS + SCHEDULE_TICK_MARGIN_MS);
		}
		expect(msToNextScheduleTick(-1, TICK_MS)).toBe(1 + SCHEDULE_TICK_MARGIN_MS);
	});

	test("a short tick keeps a margin of a tenth of the tick", () => {
		expect(msToNextScheduleTick(1_000, 5)).toBe(5.5);
	});
});

describe("the scheduler's ticker", () => {
	test("ticks never overlap: a second call waits for the look under way", async () => {
		const look = looks();
		const { scheduler } = ticker(look.fire);
		const first = scheduler.tick();
		const second = scheduler.tick();
		expect(second).toBe(first);
		expect(look.count).toBe(1);

		look.end();
		await first;
		const third = scheduler.tick();
		expect(look.count).toBe(2);
		look.end();
		await third;
	});

	test("a look that outlasts a tick is not doubled: the timer's tick joins it", async () => {
		const look = looks();
		const { scheduler, times } = ticker(look.fire);
		scheduler.start();
		expect(look.count).toBe(1);
		await times.runTo(MINUTE + 5 * 60_000, settle);
		expect(look.count).toBe(1);
		expect(times.timers()).toBe(1);

		look.end();
		await settle();
		await times.runTo(MINUTE + 5 * 60_000 + TICK_MS, settle);
		expect(look.count).toBe(2);
		look.end();
	});

	test("a hold waits for the look under way, and the looks during it see the hold", async () => {
		const look = looks();
		const { scheduler } = ticker(look.fire);
		const ticking = scheduler.tick();
		expect(look.current().held()).toBe(false);

		let held = false;
		const holding = scheduler.hold().then((release) => {
			held = true;
			return release;
		});
		await settle();
		expect(held).toBe(false);
		expect(look.current().held()).toBe(true);

		look.end();
		await ticking;
		const release = await holding;
		expect(held).toBe(true);

		const during = scheduler.tick();
		expect(look.current().held()).toBe(true);
		look.end();
		await during;

		release();
		const after = scheduler.tick();
		expect(look.current().held()).toBe(false);
		look.end();
		await after;
	});

	test("the release ticks at once when the ticker runs, and is safe to call twice", async () => {
		const look = looks();
		const { scheduler } = ticker(look.fire);
		const { scheduler: started } = ticker(look.fire);
		started.start();
		expect(look.count).toBe(1);
		look.end();
		await settle();

		const release = await started.hold();
		expect(look.count).toBe(1);
		release();
		expect(look.count).toBe(2);
		release();
		expect(look.count).toBe(2);
		look.end();
		await settle();

		const idle = await scheduler.hold();
		idle();
		expect(look.count).toBe(2);
	});

	test("two holds need two releases", async () => {
		const look = looks();
		const { scheduler } = ticker(look.fire);
		const first = await scheduler.hold();
		const second = await scheduler.hold();
		first();
		const still = scheduler.tick();
		expect(look.current().held()).toBe(true);
		look.end();
		await still;
		second();
		const free = scheduler.tick();
		expect(look.current().held()).toBe(false);
		look.end();
		await free;
	});

	test("start looks at once, then just after each half minute of the clock, until stop", async () => {
		const count = counting();
		const { scheduler, times } = ticker(count.fire);
		count.watch(times);
		scheduler.start();
		expect(count.at).toEqual([MINUTE - 17_000]);
		await times.runTo(MINUTE + 61_000, settle);
		expect(count.at).toEqual([
			MINUTE - 17_000,
			MINUTE + SCHEDULE_TICK_MARGIN_MS,
			MINUTE + 30_000 + SCHEDULE_TICK_MARGIN_MS,
			MINUTE + 60_000 + SCHEDULE_TICK_MARGIN_MS,
		]);

		scheduler.stop();
		expect(times.timers()).toBe(0);
		await times.runTo(MINUTE + 10 * 60_000, settle);
		expect(count.at).toHaveLength(4);
	});

	test("it looks as often as a free 30 second interval: 120 looks in an hour, each wait at most a tick and the margin", async () => {
		const count = counting();
		const { scheduler, times } = ticker(count.fire, MINUTE + 12_345);
		count.watch(times);
		scheduler.start();
		await times.runTo(MINUTE + 12_345 + 60 * 60_000, settle);
		expect(count.at).toHaveLength(121);
		expect(Math.max(...times.waits)).toBeLessThanOrEqual(
			TICK_MS + SCHEDULE_TICK_MARGIN_MS,
		);
		expect(Math.min(...times.waits)).toBeGreaterThan(SCHEDULE_TICK_MARGIN_MS);
	});

	test("a week of looks does not drift: the last look is as close to its tick as the first", async () => {
		const count = counting();
		const { scheduler, times } = ticker(count.fire);
		count.watch(times);
		scheduler.start();
		const week = 7 * 24 * 60 * 60_000;
		await times.runTo(MINUTE + week + 1_000, turns);
		expect(count.at.at(-1)).toBe(MINUTE + week + SCHEDULE_TICK_MARGIN_MS);
		expect(count.at).toHaveLength(2 + week / TICK_MS);
	});

	test("timers that ring late do not add up: each wait is aimed from the clock again", async () => {
		const count = counting();
		const { scheduler, times } = ticker(count.fire);
		count.watch(times);
		scheduler.start();
		for (let tick = 0; tick < 50; tick++) {
			await times.ringEarly(-40, settle);
		}
		expect(count.at.at(-1)).toBe(
			MINUTE + 49 * TICK_MS + SCHEDULE_TICK_MARGIN_MS + 40,
		);
	});

	test("a timer that rings before its tick looks, then aims at the same tick again", async () => {
		const count = counting();
		const { scheduler, times } = ticker(count.fire);
		count.watch(times);
		scheduler.start();
		await times.ringEarly(SCHEDULE_TICK_MARGIN_MS + 5, settle);
		expect(count.at).toEqual([MINUTE - 17_000, MINUTE - 5]);
		expect(times.waits.at(-1)).toBe(5 + SCHEDULE_TICK_MARGIN_MS);
		await times.runTo(MINUTE + 1_000, settle);
		expect(count.at).toEqual([
			MINUTE - 17_000,
			MINUTE - 5,
			MINUTE + SCHEDULE_TICK_MARGIN_MS,
		]);
	});

	test("a clock that jumps back or ahead never makes a hot loop or a longer wait", async () => {
		const count = counting();
		const { scheduler, times } = ticker(count.fire);
		count.watch(times);
		scheduler.start();
		await times.runTo(MINUTE + 1_000, settle);
		times.set(MINUTE - 60 * 60_000 + 29_950);
		await times.ringEarly(-30_000, settle);
		times.set(MINUTE + 3 * 24 * 60 * 60_000 + 7);
		await times.ringEarly(-9, settle);
		await times.ringEarly(0, settle);
		expect(Math.max(...times.waits)).toBeLessThanOrEqual(
			TICK_MS + SCHEDULE_TICK_MARGIN_MS,
		);
		expect(Math.min(...times.waits)).toBeGreaterThan(SCHEDULE_TICK_MARGIN_MS);
		expect(times.timers()).toBe(1);
	});

	test("there is one timer at a time, and a stop leaves none", async () => {
		const count = counting();
		const { scheduler, times } = ticker(count.fire);
		scheduler.start();
		expect(times.timers()).toBe(1);
		await times.runTo(MINUTE + 10 * 60_000, settle);
		expect(times.timers()).toBe(1);
		scheduler.stop();
		expect(times.timers()).toBe(0);
	});

	test("a second start changes nothing, and a stop is for good", async () => {
		const count = counting();
		const { scheduler, times } = ticker(count.fire);
		scheduler.start();
		scheduler.start();
		expect(count.at).toHaveLength(1);
		expect(times.timers()).toBe(1);
		scheduler.stop();
		scheduler.start();
		expect(times.timers()).toBe(0);
		await times.runTo(MINUTE + 10 * 60_000, settle);
		expect(count.at).toHaveLength(1);
	});

	test("the signal stops it: no look starts after the abort, and no timer is left", async () => {
		const count = counting();
		const { scheduler, times } = ticker(count.fire);
		const controller = new AbortController();
		scheduler.start(controller.signal);
		await times.runTo(MINUTE + 1_000, settle);
		expect(count.at).toHaveLength(2);
		controller.abort();
		expect(times.timers()).toBe(0);
		await times.runTo(MINUTE + 10 * 60_000, settle);
		expect(count.at).toHaveLength(2);
	});

	test("a signal that aborted before the start keeps it from starting, for good", async () => {
		const count = counting();
		const { scheduler, times } = ticker(count.fire);
		const controller = new AbortController();
		controller.abort();
		scheduler.start(controller.signal);
		scheduler.start();
		expect(times.timers()).toBe(0);
		await times.runTo(MINUTE + 10 * 60_000, settle);
		expect(count.at).toHaveLength(0);
	});

	test("the look under way sees a stop", async () => {
		const look = looks();
		const { scheduler } = ticker(look.fire);
		const ticking = scheduler.tick();
		expect(look.current().stopped()).toBe(false);
		scheduler.stop();
		expect(look.current().stopped()).toBe(true);
		look.end();
		await ticking;
	});

	test("a look that fails is logged, and the next look runs", async () => {
		const logged = spyOn(console, "error").mockImplementation(() => {});
		try {
			const look = looks();
			const { scheduler } = ticker(look.fire);
			const failing = scheduler.tick();
			look.end(new Error("the database is gone"));
			await failing;
			expect(logged).toHaveBeenCalledTimes(1);
			expect(logged.mock.calls[0]?.[0]).toBe(
				"[nightshift] The scheduler tick failed:",
			);

			const next = scheduler.tick();
			expect(look.count).toBe(2);
			look.end();
			await next;
		} finally {
			logged.mockRestore();
		}
	});

	test("a look that fails after a stop is not logged", async () => {
		const logged = spyOn(console, "error").mockImplementation(() => {});
		try {
			const look = looks();
			const { scheduler } = ticker(look.fire);
			const failing = scheduler.tick();
			scheduler.stop();
			look.end(new Error("the database is gone"));
			await failing;
			expect(logged).not.toHaveBeenCalled();
		} finally {
			logged.mockRestore();
		}
	});
});
