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

test("the open steps are the rows of a scan of every step, for open, ended and interrupted runs", async () => {
	const ground = await stepsGround();
	const both = async () => {
		const open = await ground.steps.here();
		expect(open).toEqual(await ground.scannedSteps());
		return open;
	};
	const walks = { runId: "walks", stepId: "walks-1" };
	const next = { runId: "walks", stepId: "walks-2" };
	const done = { runId: "done", stepId: "done-1" };
	const cut = { runId: "cut", stepId: "cut-1" };
	const left = { runId: "left", stepId: "left-1" };
	const again = { runId: "again", stepId: "again-1" };
	for (const each of [done, walks, cut, left, again]) {
		await ground.startStep(each);
	}
	expect(await both()).toEqual([done, walks, cut, left, again]);

	await ground.endStep(done);
	await ground.endRun("done", "finished");
	await ground.endStep(cut);
	await ground.endRun("cut", "interrupted");
	await ground.endRun("left", "failed");
	await ground.endStep(again);
	await ground.reopenStep(again);
	await ground.endStep(walks);
	await ground.startStep(next);
	expect(await both()).toEqual([left, next]);
});

test("after a fill that failed for a run, the open step of that run still counts", async () => {
	const ground = await stepsGround();
	const kept = { runId: "kept", stepId: "kept-1" };
	const lost = { runId: "lost", stepId: "lost-1" };
	const later = { runId: "lost", stepId: "lost-2" };
	await ground.startStep(kept);
	await ground.startStep(lost);
	await ground.loseFacts("lost");
	const steps = ground.newSteps();
	expect(await steps.here()).toEqual([kept, lost]);
	expect(await steps.here()).toEqual(await ground.scannedSteps());

	await ground.endStep(lost);
	await ground.startStep(later);
	expect(await steps.here()).toEqual([kept, later]);
	await ground.endStep(kept);
	expect(await steps.here()).toEqual([later]);
	expect(await steps.here()).toEqual(await ground.scannedSteps());
});
