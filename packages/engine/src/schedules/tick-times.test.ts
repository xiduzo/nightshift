import { afterEach, describe, expect, test } from "bun:test";
import type { Schedule } from "@nightshift/flows";
import { atLocal, utc } from "@nightshift/time/testing";
import {
	createScheduleTicker,
	DEFAULT_SCHEDULE_TICK_MS,
	SCHEDULE_TICK_MARGIN_MS,
	type ScheduleTicker,
} from "./adapters/in/schedule-ticker";
import { fireDueSchedules } from "./application/fire-due-schedules";
import { createScheduleWatch } from "./domain/schedule-watch";
import { schedulePorts, tickTimes } from "./test-support";

const P = "project-1";
const MARGIN = SCHEDULE_TICK_MARGIN_MS;
const MINUTE = 60_000;
const AMSTERDAM = "Europe/Amsterdam";

function at(day: number, hours: number, minutes = 0, seconds = 0): number {
	return atLocal(2026, 9, day, hours, minutes, seconds);
}

function nightly(extra: Partial<Schedule> = {}): Schedule {
	return {
		id: "nightly",
		flow: "night",
		inputs: {},
		cron: "0 22 * * *",
		enabled: true,
		...extra,
	};
}

let tickers: ScheduleTicker[] = [];
afterEach(() => {
	for (const ticker of tickers) ticker.stop();
	tickers = [];
});

type Start = { project: string; schedule: string; due: number; late: number };

async function night(
	schedules: Schedule[],
	startedAt = at(16, 21, 59, 43),
	projects: Record<string, Schedule[]> = {},
) {
	const ports = await schedulePorts(startedAt);
	const all = { [P]: schedules, ...projects };
	for (const [id, own] of Object.entries(all)) {
		ports.projects.add({ id, spaceId: "space-1" });
		ports.store.seed(id, { schedules: own });
	}
	const times = tickTimes(startedAt);
	const starts: Start[] = [];
	const start = ports.runs.start;
	ports.runs.start = async (input, trigger) => {
		const run = await start(input, trigger);
		if (trigger.kind === "schedule") {
			starts.push({
				project: input.projectId,
				schedule: trigger.scheduleId,
				due: trigger.at,
				late: times.clock() - trigger.at,
			});
		}
		ports.runs.setStatus(run.id, "finished");
		return run;
	};
	const fire = fireDueSchedules({
		...ports,
		clock: times.clock,
		log: ports.openLog(),
		watch: createScheduleWatch(startedAt),
	});
	let looks: Promise<void>[] = [];
	let lookCount = 0;
	const ticker = createScheduleTicker({
		tickMs: DEFAULT_SCHEDULE_TICK_MS,
		clock: times.clock,
		timer: times.timer,
		fire: (tick) => {
			lookCount++;
			const look = fire(tick);
			looks.push(look);
			return look;
		},
	});
	tickers.push(ticker);
	async function looked(): Promise<void> {
		const open = looks;
		looks = [];
		await Promise.all(open);
		await new Promise<void>((resolve) => setTimeout(resolve, 0));
	}
	ticker.start();
	await looked();
	return {
		ports,
		times,
		ticker,
		starts,
		looks: () => lookCount,
		runTo: (until: number) => times.runTo(until, looked),
		ringEarly: (ms: number) => times.ringEarly(ms, looked),
		async sleepTo(until: number) {
			times.set(until);
			await times.runTo(until, looked);
		},
		skips: async () =>
			(await ports.facts()).flatMap((fact) =>
				fact.kind === "skipped" ? [{ at: fact.at, reason: fact.reason }] : [],
			),
	};
}

describe("a schedule starts at its time", () => {
	test("Night Shift started 17 s before the minute: the run starts 0.1 s after it, not 13 s", async () => {
		const { starts, runTo } = await night([nightly()]);
		await runTo(at(16, 22, 0, 59));
		expect(starts).toEqual([
			{ project: P, schedule: "nightly", due: at(16, 22), late: MARGIN },
		]);
	});

	test("from any second of the minute that Night Shift starts at, the run is 0.1 s late", async () => {
		const late: number[] = [];
		for (const second of [0, 1, 14, 29, 30, 31, 45, 59]) {
			const { starts, runTo } = await night(
				[nightly()],
				at(16, 21, 58, second) + 123,
			);
			await runTo(at(16, 22, 1));
			late.push(...starts.map((start) => start.late));
		}
		expect(late).toEqual(Array.from({ length: 8 }, () => MARGIN));
	});

	test("never early: a timer that rings 3 ms before the minute starts nothing, and the run still starts once", async () => {
		const { starts, ringEarly, runTo, ports } = await night([nightly()]);
		await ringEarly(MARGIN + 3);
		expect(starts).toEqual([]);
		expect(await ports.facts()).toEqual([]);

		await runTo(at(16, 22, 5));
		expect(starts).toEqual([
			{ project: P, schedule: "nightly", due: at(16, 22), late: MARGIN },
		]);
	});

	test("a timer that rings a few ms early, after the minute, starts the run once", async () => {
		const { starts, ringEarly, runTo } = await night([nightly()]);
		await ringEarly(4);
		expect(starts).toEqual([
			{ project: P, schedule: "nightly", due: at(16, 22), late: MARGIN - 4 },
		]);
		await runTo(at(16, 22, 10));
		expect(starts).toHaveLength(1);
	});

	test("no start is ever before its time, with timers that ring early or late by any amount", async () => {
		const { starts, ringEarly } = await night([nightly({ cron: "* * * * *" })]);
		const offsets = [150, -20, 99, 101, 0, -400, 3, 100, -31_000, 250, 7];
		for (let round = 0; round < 40; round++) {
			await ringEarly(offsets[round % offsets.length] ?? 0);
		}
		expect(starts.length).toBeGreaterThan(5);
		expect(starts.filter((start) => start.late < 0)).toEqual([]);
		expect(new Set(starts.map((start) => start.due)).size).toBe(starts.length);
	});
});

describe("never twice, never skipped", () => {
	test("six hours of a five-minute schedule: each time once, each 0.1 s after it", async () => {
		const { starts, runTo, skips } = await night([
			nightly({ cron: "*/5 * * * *" }),
		]);
		await runTo(at(17, 4, 0, 30));
		const first = at(16, 21, 55);
		expect(starts.map((start) => start.due)).toEqual(
			Array.from({ length: 74 }, (_, index) => first + index * 5 * MINUTE),
		);
		expect(starts.map((start) => start.late)).toEqual([
			4 * MINUTE + 43_000,
			...Array.from({ length: 73 }, () => MARGIN),
		]);
		expect(await skips()).toEqual([]);
	});

	test("the night the clock goes back: a fixed time in the repeated hour starts once, an hourly one in both copies", async () => {
		const { starts, runTo, skips } = await night(
			[
				nightly({ id: "fixed", cron: "30 2 * * *", timeZone: AMSTERDAM }),
				nightly({ id: "hourly", cron: "0 * * * *", timeZone: AMSTERDAM }),
			],
			utc(2026, 9, 24, 23, 30, 17),
		);
		await runTo(utc(2026, 9, 25, 3, 0, 30));
		const of = (id: string) =>
			starts.filter((start) => start.schedule === id).map((s) => s.due);
		expect(of("fixed")).toEqual([utc(2026, 9, 25, 0, 30)]);
		expect(of("hourly")).toEqual([
			utc(2026, 9, 25, 0),
			utc(2026, 9, 25, 1),
			utc(2026, 9, 25, 2),
			utc(2026, 9, 25, 3),
		]);
		expect(new Set(starts.map((start) => start.late))).toEqual(
			new Set([MARGIN]),
		);
		expect(await skips()).toEqual([]);
	});

	test("the night the clock goes ahead: a time in the skipped hour starts once, at the start of the next hour", async () => {
		const { starts, runTo, skips } = await night(
			[nightly({ id: "fixed", cron: "30 2 * * *", timeZone: AMSTERDAM })],
			utc(2027, 2, 27, 23, 30, 17),
		);
		await runTo(utc(2027, 2, 28, 4));
		expect(starts).toEqual([
			{
				project: P,
				schedule: "fixed",
				due: utc(2027, 2, 28, 1),
				late: MARGIN,
			},
		]);
		expect(await skips()).toEqual([]);
	});

	test("a schedule added between two looks starts at its time", async () => {
		const { starts, runTo, ports, skips } = await night([]);
		await runTo(at(16, 21, 59, 50));
		ports.store.seed(P, { schedules: [nightly()] });
		await runTo(at(16, 22, 5));
		expect(starts).toEqual([
			{ project: P, schedule: "nightly", due: at(16, 22), late: MARGIN },
		]);
		expect(await skips()).toEqual([]);
	});

	test("a schedule moved to a later minute between two looks starts only at the new time", async () => {
		const { starts, runTo, ports } = await night([nightly()]);
		await runTo(at(16, 21, 59, 50));
		ports.store.seed(P, { schedules: [nightly({ cron: "1 22 * * *" })] });
		await runTo(at(16, 22, 5));
		expect(starts).toEqual([
			{ project: P, schedule: "nightly", due: at(16, 22, 1), late: MARGIN },
		]);
	});

	test("a schedule removed or turned off between two looks does not start", async () => {
		const { starts, runTo, ports, skips } = await night(
			[nightly()],
			at(16, 21, 59, 43),
			{ "project-2": [nightly({ id: "other" })] },
		);
		await runTo(at(16, 21, 59, 50));
		ports.store.seed(P, { schedules: [] });
		ports.store.seed("project-2", {
			schedules: [nightly({ id: "other", enabled: false })],
		});
		await runTo(at(16, 22, 5));
		expect(starts).toEqual([]);
		expect(await skips()).toEqual([]);
	});

	test("a schedule paused between two looks is skipped once, and starts at its next time", async () => {
		const twice = nightly({ cron: "0,5 22 * * *" });
		const { starts, runTo, ports, skips } = await night([twice]);
		await runTo(at(16, 21, 59, 50));
		ports.store.seed(P, {
			schedules: [{ ...twice, pausedUntil: at(16, 22) + 1 }],
		});
		await runTo(at(16, 22, 6));
		expect(await skips()).toEqual([
			{ at: at(16, 22), reason: "You paused this schedule for tonight." },
		]);
		expect(starts).toEqual([
			{ project: P, schedule: "nightly", due: at(16, 22, 5), late: MARGIN },
		]);
	});

	test("while schedules are paused nothing starts, and a time from the pause does not start after it", async () => {
		const { starts, runTo, ports, skips } = await night([
			nightly({ cron: "0,10,20 22 * * *" }),
		]);
		await runTo(at(16, 21, 59, 50));
		ports.switch.turn(false);
		await runTo(at(16, 22, 5));
		expect(starts).toEqual([]);
		ports.switch.turn(true);
		await runTo(at(16, 22, 21));
		expect(starts).toEqual([
			{ project: P, schedule: "nightly", due: at(16, 22, 10), late: MARGIN },
			{ project: P, schedule: "nightly", due: at(16, 22, 20), late: MARGIN },
		]);
		expect(await skips()).toEqual([]);
	});

	test("a held scheduler starts nothing, and the release looks at once", async () => {
		const { starts, runTo, ticker, times } = await night([nightly()]);
		const release = await ticker.hold();
		await runTo(at(16, 22, 0, 7));
		expect(starts).toEqual([]);
		release();
		await runTo(times.clock());
		expect(starts).toEqual([
			{ project: P, schedule: "nightly", due: at(16, 22), late: 7_000 },
		]);
	});
});

describe("the computer sleeps past a time", () => {
	test("a wake within 15 minutes of the time starts the run once, with the time it was due", async () => {
		const { starts, runTo, sleepTo, skips } = await night([nightly()]);
		await runTo(at(16, 21, 59, 50));
		await sleepTo(at(16, 22, 9, 12));
		await runTo(at(16, 23));
		expect(starts).toEqual([
			{
				project: P,
				schedule: "nightly",
				due: at(16, 22),
				late: 9 * MINUTE + 12_000,
			},
		]);
		expect(await skips()).toEqual([]);
	});

	test("a wake later than that skips the time once and tells of the miss, and the next time starts on time", async () => {
		const { starts, runTo, sleepTo, skips, ports } = await night([
			nightly({ cron: "0 22,23 * * *" }),
		]);
		await runTo(at(16, 21, 59, 50));
		await sleepTo(at(16, 22, 40, 12));
		await runTo(at(16, 23, 1));
		expect(await skips()).toEqual([
			{
				at: at(16, 22),
				reason:
					"Missed by 40 min. Night Shift was off, or the computer was asleep. This schedule starts at most 15 min late.",
			},
		]);
		expect(ports.notices.misses).toMatchObject([
			{ scheduleId: "nightly", at: at(16, 22) },
		]);
		expect(starts).toEqual([
			{ project: P, schedule: "nightly", due: at(16, 23), late: MARGIN },
		]);
	});

	test("a sleep past several times of one schedule starts only the newest one, and says nothing of the others", async () => {
		const { starts, runTo, sleepTo, skips } = await night([
			nightly({ cron: "* * * * *" }),
		]);
		await runTo(at(16, 22, 0, 10));
		await sleepTo(at(16, 22, 4, 47));
		expect(starts.map((start) => start.due)).toEqual([
			at(16, 21, 59),
			at(16, 22),
			at(16, 22, 4),
		]);
		expect(starts[2]?.late).toBe(47_000);
		await runTo(at(16, 22, 6, 30));
		expect(starts.map((start) => start.due)).toEqual([
			at(16, 21, 59),
			at(16, 22),
			at(16, 22, 4),
			at(16, 22, 5),
			at(16, 22, 6),
		]);
		expect(await skips()).toEqual([]);
	});

	test("a look that stalls past a time starts it when the look ends: the release of a long hold", async () => {
		const { starts, runTo, ticker, times } = await night([nightly()]);
		const release = await ticker.hold();
		await runTo(at(16, 22, 12));
		release();
		await runTo(times.clock());
		expect(starts).toEqual([
			{ project: P, schedule: "nightly", due: at(16, 22), late: 12 * MINUTE },
		]);
	});
});

describe("one computer starts the schedules of every project", () => {
	test("schedules due at the same second all start in one look, project by project, in the order of the list", async () => {
		const { starts, runTo, looks } = await night(
			[nightly({ id: "b" }), nightly({ id: "a" })],
			at(16, 21, 59, 43),
			{
				"project-3": [nightly({ id: "c" })],
				"project-2": [nightly({ id: "d" }), nightly({ id: "a" })],
			},
		);
		const before = looks();
		await runTo(at(16, 22, 0, 1));
		expect(looks()).toBe(before + 1);
		expect(starts).toEqual([
			{ project: P, schedule: "b", due: at(16, 22), late: MARGIN },
			{ project: P, schedule: "a", due: at(16, 22), late: MARGIN },
			{ project: "project-3", schedule: "c", due: at(16, 22), late: MARGIN },
			{ project: "project-2", schedule: "d", due: at(16, 22), late: MARGIN },
			{ project: "project-2", schedule: "a", due: at(16, 22), late: MARGIN },
		]);
	});
});

describe("a stop", () => {
	test("leaves no timer, and a time after it does not start", async () => {
		const { starts, runTo, ticker, times } = await night([nightly()]);
		await runTo(at(16, 21, 59, 50));
		expect(times.timers()).toBe(1);
		ticker.stop();
		expect(times.timers()).toBe(0);
		await runTo(at(16, 22, 5));
		expect(starts).toEqual([]);
	});
});
