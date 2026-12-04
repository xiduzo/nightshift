import { expect, test } from "bun:test";
import { inMemoryMeasuredSteps } from "../adapters/out/in-memory-measured-steps";
import { inMemoryProcessMeter } from "../adapters/out/in-memory-process-meter";
import { createStepMeter } from "../domain/step-meter";
import { MIDNIGHT, stepsGround } from "../test-support";
import { meterSteps } from "./meter-steps";

const NJ_PER_WH = 3.6e12;

const sample = (pid: number, ppid: number, wh: number) => ({
	pid,
	ppid,
	cpuMs: 0,
	endedCpuMs: 0,
	energyNj: wh * NJ_PER_WH,
	step: null,
});

test("a step that ends here gets the energy of Night Shift and its processes while it ran", async () => {
	let at = MIDNIGHT;
	const ground = await stepsGround(() => at);
	const meter = inMemoryProcessMeter({ stepOf: () => null });
	const measured = inMemoryMeasuredSteps();
	const tick = meterSteps(
		{ meter, steps: ground.steps, measured, now: () => at },
		createStepMeter(),
	);
	const s1 = { runId: "r1", stepId: "s1" };
	meter.set([sample(10, 1, 1), sample(99, 2, 50)]);
	await tick({ rootPid: 10, wattsPerCore: 10 });
	await ground.startStep(s1);
	at += 15_000;
	meter.set([sample(10, 1, 2), sample(11, 10, 1), sample(99, 2, 90)]);
	await tick({ rootPid: 10, wattsPerCore: 10 });
	await ground.endStep(s1);
	at += 15_000;
	await tick({ rootPid: 10, wattsPerCore: 10 });
	expect(measured.recorded).toEqual([
		{
			...s1,
			wh: 2,
			kind: "measured",
			from: MIDNIGHT,
			to: MIDNIGHT + 30_000,
		},
	]);
});

test("a figure that could not be written is written on the next tick", async () => {
	let at = MIDNIGHT;
	const ground = await stepsGround(() => at);
	const meter = inMemoryProcessMeter({ stepOf: () => null });
	const twin = inMemoryMeasuredSteps();
	let failures = 1;
	const measured = {
		...twin,
		record: async (step: Parameters<typeof twin.record>[0]) => {
			if (failures-- > 0) throw new Error("The log is busy.");
			await twin.record(step);
		},
	};
	const tick = meterSteps(
		{ meter, steps: ground.steps, measured, now: () => at },
		createStepMeter(),
	);
	const s1 = { runId: "r1", stepId: "s1" };
	meter.set([sample(10, 1, 1)]);
	await tick({ rootPid: 10, wattsPerCore: 10 });
	await ground.startStep(s1);
	at += 15_000;
	meter.set([sample(10, 1, 3)]);
	await tick({ rootPid: 10, wattsPerCore: 10 });
	await ground.endStep(s1);
	at += 15_000;
	await expect(tick({ rootPid: 10, wattsPerCore: 10 })).rejects.toThrow(
		"The log is busy.",
	);
	at += 15_000;
	await tick({ rootPid: 10, wattsPerCore: 10 });
	await tick({ rootPid: 10, wattsPerCore: 10 });
	expect(twin.recorded).toEqual([
		{ ...s1, wh: 2, kind: "measured", from: MIDNIGHT, to: MIDNIGHT + 30_000 },
	]);
});
