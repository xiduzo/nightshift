import { describe, expect, test } from "bun:test";
import { TICK_MARGIN_MS, tickTimes } from "@nightshift/time/testing";
import {
	createHeldStartTicker,
	HELD_START_TICK_MS,
} from "./adapters/in/held-start-ticker";
import { moveHeldStarts } from "./application/move-held-starts";
import { releaseHeldStarts } from "./application/release-held-starts";
import type { HeldStart } from "./domain/held-start";
import { heldGround, T0 } from "./test-support";

const HOUR = 3_600_000;
const MINUTE = 60_000;

async function night(startedAt: number, holds: Partial<HeldStart>[]) {
	const ground = await heldGround();
	const times = tickTimes(startedAt);
	const ports = { ...ground.ports, now: times.clock };
	for (const [index, fields] of holds.entries()) {
		await ports.log.held(ground.aHold(`h${index + 1}`, fields));
	}
	const begun: number[] = [];
	const start = ports.runs.start;
	ports.runs.start = async (actor, request) => {
		begun.push(times.clock());
		return start(actor, request);
	};
	const release = releaseHeldStarts(ports);
	let looks: Promise<unknown>[] = [];
	let lookCount = 0;
	const stop = new AbortController();
	const ticker = createHeldStartTicker({
		tickMs: HELD_START_TICK_MS,
		clock: times.clock,
		timer: times.timer,
		move: moveHeldStarts(ports),
		release: (request) => {
			lookCount++;
			const look = release(request);
			looks.push(look);
			return look;
		},
	});
	async function looked(): Promise<void> {
		for (let turn = 0; turn < 3; turn++) {
			await new Promise<void>((resolve) => setTimeout(resolve, 0));
			const open = looks;
			looks = [];
			await Promise.all(open);
		}
	}
	ticker.start(stop.signal);
	await looked();
	return {
		times,
		begun,
		looks: () => lookCount,
		stop: () => stop.abort(),
		runTo: (until: number) => times.runTo(until, looked),
	};
}

describe("a held start begins at its time", () => {
	test("Night Shift started 17 s before the hour: the start begins 0.1 s after it, not 13 s", async () => {
		const { begun, runTo } = await night(T0 + HOUR - 17_000, [{}]);
		await runTo(T0 + HOUR + 59_000);
		expect(begun).toEqual([T0 + HOUR + TICK_MARGIN_MS]);
	});

	test("from any second that Night Shift starts at, the start is 0.1 s late", async () => {
		for (const offset of [1, 999, 13_457, 29_999, 30_000, 30_001, 59_999]) {
			const { begun, runTo, stop } = await night(T0 + offset, [{}]);
			await runTo(T0 + HOUR + MINUTE);
			stop();
			expect(begun).toEqual([T0 + HOUR + TICK_MARGIN_MS]);
		}
	});

	test("the look before the hour starts nothing", async () => {
		const { begun, runTo } = await night(T0 + 13_457, [{}]);
		await runTo(T0 + HOUR - 1);
		expect(begun).toEqual([]);
	});

	test("a start that waited its longest begins 0.1 s after that minute", async () => {
		const { begun, runTo } = await night(T0 + 7_003, [
			{ startAt: T0 + 5 * HOUR, latest: T0 + 20 * MINUTE },
		]);
		await runTo(T0 + 21 * MINUTE);
		expect(begun).toEqual([T0 + 20 * MINUTE + TICK_MARGIN_MS]);
	});

	test("it looks once at the start and then twice a minute", async () => {
		const { looks, runTo } = await night(T0 + 13_457, []);
		await runTo(T0 + HOUR);
		expect(looks()).toBe(1 + 119);
	});

	test("a stop leaves no timer", async () => {
		const { times, stop, runTo, looks } = await night(T0 + 13_457, []);
		await runTo(T0 + MINUTE);
		stop();
		expect(times.timers()).toBe(0);
		await runTo(T0 + HOUR);
		expect(looks()).toBe(2);
	});
});
