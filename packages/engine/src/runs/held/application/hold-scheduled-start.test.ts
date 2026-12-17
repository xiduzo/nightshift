import { expect, test } from "bun:test";
import { heldGround, T0 } from "../test-support";
import { holdScheduledStart } from "./hold-scheduled-start";

const NIGHT = { projectId: "p1", flowName: "night" } as const;
const TRIGGER = { kind: "webhook", scheduleId: "review", at: T0 } as const;

test("a webhook start waits for the cleanest hour, and starts at it with its trigger", async () => {
	const ground = await heldGround();
	const { ports } = ground;
	ports.hours.picks({
		at: T0 + 3_600_000,
		share: 52,
		source: "forecast",
		now: false,
	});
	const held = await holdScheduledStart(ports)({
		spaceId: ground.spaceId,
		input: NIGHT,
		trigger: TRIGGER,
		waitMinutes: 120,
	});
	expect(held).toEqual({ holdId: "hold-1" });
	expect(await ports.log.open()).toMatchObject([
		{
			trigger: TRIGGER,
			startedBy: null,
			startAt: T0 + 3_600_000,
			latest: T0 + 7_200_000,
		},
	]);
	expect(ports.scheduled.started).toEqual([]);
});

test("a webhook start without a cleaner hour starts at once", async () => {
	const ground = await heldGround();
	const started = await holdScheduledStart(ground.ports)({
		spaceId: ground.spaceId,
		input: NIGHT,
		trigger: TRIGGER,
		waitMinutes: 120,
	});
	expect(started).toEqual({ runId: "scheduled-run-1" });
	expect(ground.ports.scheduled.started).toEqual([
		{ input: NIGHT, trigger: TRIGGER },
	]);
});

test("the wait of a scheduled start counts from the time it was due, and ends at its stop time", async () => {
	const ground = await heldGround();
	const { ports } = ground;
	ground.at(T0 + 600_000);
	ports.hours.picks({
		at: T0 + 3_600_000,
		share: 52,
		source: "forecast",
		now: false,
	});
	await holdScheduledStart(ports)({
		spaceId: ground.spaceId,
		input: { ...NIGHT, stopAt: T0 + 5_400_000 },
		trigger: TRIGGER,
		waitMinutes: 120,
	});
	expect(await ports.log.open()).toMatchObject([
		{ at: T0 + 600_000, latest: T0 + 5_400_000 },
	]);
	await holdScheduledStart(ports)({
		spaceId: ground.spaceId,
		input: NIGHT,
		trigger: TRIGGER,
		waitMinutes: 120,
	});
	expect((await ports.log.open()).map((held) => held.latest)).toEqual([
		T0 + 5_400_000,
		T0 + 7_200_000,
	]);
});
