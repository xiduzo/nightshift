import { expect, test } from "bun:test";
import { DAY_MS, HOUR_MS } from "@nightshift/time";
import { MIDNIGHT, stepsGround } from "../../test-support";
import { drizzleOpenSteps } from "./drizzle-open-steps";

const s1 = { runId: "r1", stepId: "s1" };
const s2 = { runId: "r1", stepId: "s2" };

test("a step that runs here is open until it ends", async () => {
	const ground = await stepsGround();
	await ground.startStep(s1);
	await ground.startStep(s2);
	expect(await ground.steps.here()).toEqual([s1, s2]);
	await ground.endStep(s1);
	expect(await ground.steps.here()).toEqual([s2]);
});

test("a step of another computer, or of a run another computer walks, is not open here", async () => {
	const ground = await stepsGround();
	await ground.startStep(s1, { deviceId: "device-there" });
	const s3 = { runId: "r2", stepId: "s3" };
	await ground.startStep(s3, { walkerId: "device-there" });
	expect(await ground.steps.here()).toEqual([]);
	const there = drizzleOpenSteps({
		db: ground.db,
		walkerId: async () => "device-there",
		now: () => MIDNIGHT,
	});
	expect(await there.here()).toEqual([]);
	await ground.startStep(
		{ runId: "r2", stepId: "s4" },
		{ walkerId: "device-there", deviceId: "device-there" },
	);
	expect(await there.here()).toEqual([{ runId: "r2", stepId: "s4" }]);
});

test("a step that started more than a day ago is not open", async () => {
	const ground = await stepsGround();
	await ground.startStep(s1, { at: MIDNIGHT - DAY_MS - HOUR_MS });
	await ground.startStep(s2, { at: MIDNIGHT - DAY_MS + HOUR_MS });
	expect(await ground.steps.here()).toEqual([s2]);
});
