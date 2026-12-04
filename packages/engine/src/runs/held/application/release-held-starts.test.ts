import { describe, expect, test } from "bun:test";
import { Refusal, wordsFor } from "@nightshift/refusal";
import { heldGround, T0 } from "../test-support";
import { releaseHeldStarts } from "./release-held-starts";

const running = { stopped: () => false };
const HOUR = 3_600_000;

describe("the ticker of held starts", () => {
	test("starts the starts of this computer when their hour comes", async () => {
		const ground = await heldGround();
		const { log } = ground.ports;
		await log.held(ground.aHold("h1"));
		await log.held(ground.aHold("h2", { startAt: T0 + 2 * HOUR }));
		await log.held(ground.aHold("h3", { walkerId: "another-device" }));
		ground.at(T0 + HOUR);
		await releaseHeldStarts(ground.ports)(running);
		expect((await log.open()).map((one) => one.holdId)).toEqual(["h3", "h2"]);
		expect((await ground.ends()).map((e) => e.payload)).toMatchObject([
			{ holdId: "h1", how: "time", runId: "run-1" },
		]);
	});

	test("a refused start ends the hold and says why", async () => {
		const ground = await heldGround();
		await ground.ports.log.held(ground.aHold("h1"));
		ground.ports.runs.refuses(
			new Refusal("conflict", "The run cap is reached."),
		);
		ground.at(T0 + HOUR);
		expect(await releaseHeldStarts(ground.ports)(running)).toEqual([]);
		expect(await ground.ports.log.open()).toEqual([]);
		expect((await ground.ends()).map((e) => e.payload)).toEqual([
			{
				holdId: "h1",
				projectId: "p1",
				how: "time",
				runId: null,
				error: "The run cap is reached.",
			},
		]);
	});

	test("a start that breaks ends the hold, and the ticker hears of it", async () => {
		const ground = await heldGround();
		await ground.ports.log.held(ground.aHold("h1"));
		const broken = new Error("disk full");
		ground.ports.runs.refuses(broken);
		ground.at(T0 + HOUR);
		expect(await releaseHeldStarts(ground.ports)(running)).toEqual([
			{ holdId: "h1", cause: broken },
		]);
		expect((await ground.ends()).map((e) => e.payload)).toMatchObject([
			{ holdId: "h1", how: "time", runId: null, error: wordsFor(broken) },
		]);
	});

	test("a held webhook start starts with its trigger", async () => {
		const ground = await heldGround();
		const trigger = { kind: "webhook", scheduleId: "review", at: T0 } as const;
		await ground.ports.log.held(
			ground.aHold("h1", { trigger, startedBy: null }),
		);
		ground.at(T0 + HOUR);
		await releaseHeldStarts(ground.ports)(running);
		expect(ground.ports.runs.started).toEqual([]);
		expect(ground.ports.scheduled.started).toEqual([
			{ input: { projectId: "p1", flowName: "night" }, trigger },
		]);
		expect((await ground.ends()).map((e) => e.payload)).toMatchObject([
			{ holdId: "h1", runId: "scheduled-run-1" },
		]);
	});
});
