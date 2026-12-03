import { expect, test } from "bun:test";
import { heldGround, T0 } from "../test-support";
import { holdScheduledStart } from "./hold-scheduled-start";

const NIGHT = { projectId: "p1", flowName: "night" } as const;
const TRIGGER = { kind: "webhook", scheduleId: "review", at: T0 } as const;

test("a webhook start waits for the cleanest hour, and starts at it with its trigger", async () => {
	const ground = await heldGround();
	const { ports } = ground;
	ports.hours.picks({ at: T0 + 3_600_000, share: 52, now: false });
	const held = await holdScheduledStart(ports)({
		spaceId: ground.spaceId,
		input: NIGHT,
		trigger: TRIGGER,
		latest: T0 + 7_200_000,
	});
	expect(held).toEqual({ holdId: "hold-1" });
	expect(await ports.log.open()).toMatchObject([
		{ trigger: TRIGGER, startedBy: null, startAt: T0 + 3_600_000 },
	]);
	expect(ports.scheduled.started).toEqual([]);
});

test("a webhook start without a cleaner hour starts at once", async () => {
	const ground = await heldGround();
	const started = await holdScheduledStart(ground.ports)({
		spaceId: ground.spaceId,
		input: NIGHT,
		trigger: TRIGGER,
		latest: T0 + 7_200_000,
	});
	expect(started).toEqual({ runId: "scheduled-run-1" });
	expect(ground.ports.scheduled.started).toEqual([
		{ input: NIGHT, trigger: TRIGGER },
	]);
});
