import { describe, expect, test } from "bun:test";
import { heldGround, T0 } from "../test-support";
import { moveHeldStarts } from "./move-held-starts";
import { releaseHeldStarts } from "./release-held-starts";

const running = { stopped: () => false };
const HOUR = 3_600_000;
const pickAt = (at: number, share: number) =>
	({ at, share, source: "forecast", now: false }) as const;

describe("a start that waits follows the newest forecast", () => {
	test("moves to the hour that now has the most sun and wind", async () => {
		const ground = await heldGround();
		const { log, hours } = ground.ports;
		await log.held(ground.aHold("h1"));
		await log.held(ground.aHold("h2", { walkerId: "another-device" }));
		hours.picks(pickAt(T0 + 2 * HOUR, 61));
		await moveHeldStarts(ground.ports)(running);
		const open = await log.open();
		expect(
			open.map(({ holdId, startAt, share }) => [holdId, startAt, share]),
		).toEqual([
			["h2", T0 + HOUR, 55],
			["h1", T0 + 2 * HOUR, 61],
		]);
	});

	test("keeps its hour when the pick is the same, or when nothing is known", async () => {
		const ground = await heldGround();
		const { log, hours } = ground.ports;
		const held = ground.aHold("h1");
		await log.held(held);
		for (const pick of [pickAt(held.startAt, 70), null]) {
			hours.picks(pick);
			await moveHeldStarts(ground.ports)(running);
		}
		expect(await log.open()).toEqual([held]);
	});

	test("a start whose hour came is left to start", async () => {
		const ground = await heldGround();
		const { log, hours } = ground.ports;
		await log.held(ground.aHold("h1"));
		hours.picks(pickAt(T0 + 2 * HOUR, 61));
		ground.at(T0 + HOUR);
		await moveHeldStarts(ground.ports)(running);
		await releaseHeldStarts(ground.ports)(running);
		expect((await ground.ends()).map((e) => e.payload)).toMatchObject([
			{ holdId: "h1", how: "time", runId: "run-1" },
		]);
	});

	test("starts at once when the hour it waits in became the best", async () => {
		const ground = await heldGround();
		const { log, hours } = ground.ports;
		await log.held(ground.aHold("h1", { startAt: T0 + 2 * HOUR }));
		ground.at(T0 + 20 * 60_000);
		hours.picks({
			at: T0 + 20 * 60_000,
			share: 64,
			source: "forecast",
			now: true,
		});
		await moveHeldStarts(ground.ports)(running);
		await releaseHeldStarts(ground.ports)(running);
		expect(await log.open()).toEqual([]);
		expect((await ground.ends()).map((e) => e.payload)).toMatchObject([
			{ holdId: "h1", how: "time", runId: "run-1" },
		]);
	});
});
