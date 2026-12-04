import { describe, expect, test } from "bun:test";
import {
	inMemoryMeasuredSteps,
	inMemoryOpenSteps,
	inMemoryProcessMeter,
} from "../adapters/out/in-memory-process-meter";
import { meterSteps } from "./meter-steps";

const NJ_PER_WH = 3.6e12;

function setUp() {
	const meter = inMemoryProcessMeter({ stepOf: () => null });
	const steps = inMemoryOpenSteps();
	const measured = inMemoryMeasuredSteps();
	const recorded = measured.recorded;
	let at = 0;
	const tick = meterSteps({ meter, steps, measured, now: () => at });
	const process = (
		pid: number,
		ppid: number,
		wh: number,
		step: string | null = null,
	) => ({
		pid,
		ppid,
		cpuMs: 0,
		endedCpuMs: 0,
		energyNj: wh * NJ_PER_WH,
		step,
	});
	const read = (wh: number, child: number | null = null) =>
		meter.set([
			process(10, 1, wh),
			...(child === null ? [] : [process(11, 10, child)]),
		]);
	const readMarked = (
		daemon: number,
		marked: readonly [pid: number, wh: number, step: string][],
	) =>
		meter.set([
			process(10, 1, daemon),
			...marked.map(([pid, wh, step]) => process(pid, 10, wh, step)),
		]);
	const step = async (time: number) => {
		at = time;
		await tick({ rootPid: 10, wattsPerCore: 10 });
	};
	return { steps, recorded, read, readMarked, step };
}

describe("the energy of a step on this computer", () => {
	test("is the growth of Night Shift and its processes while the step is the only one", async () => {
		const { steps, recorded, read, step } = setUp();
		read(1);
		await step(0);
		steps.open([{ runId: "r1", stepId: "s1" }]);
		read(1.5, 2);
		await step(15);
		read(2, 3);
		await step(30);
		steps.open([]);
		await step(45);
		expect(recorded).toEqual([
			{ runId: "r1", stepId: "s1", wh: 4, kind: "measured", from: 0, to: 45 },
		]);
	});

	test("two steps at once each get the work of their own processes, and not the work of Night Shift", async () => {
		const { steps, recorded, readMarked, step } = setUp();
		readMarked(1, [
			[20, 0, "s1"],
			[30, 0, "s2"],
		]);
		await step(0);
		steps.open([
			{ runId: "r1", stepId: "s1" },
			{ runId: "r2", stepId: "s2" },
		]);
		readMarked(3, [
			[20, 2, "s1"],
			[30, 0.5, "s2"],
			[31, 0.25, "s2"],
		]);
		await step(15);
		steps.open([]);
		await step(30);
		expect(recorded).toEqual([
			{ runId: "r1", stepId: "s1", wh: 2, kind: "measured", from: 0, to: 30 },
			{
				runId: "r2",
				stepId: "s2",
				wh: 0.75,
				kind: "measured",
				from: 0,
				to: 30,
			},
		]);
	});

	test("two steps without marks share the computer, so neither gets a figure", async () => {
		const { steps, recorded, read, step } = setUp();
		read(1);
		await step(0);
		steps.open([
			{ runId: "r1", stepId: "s1" },
			{ runId: "r2", stepId: "s2" },
		]);
		read(2);
		await step(15);
		steps.open([]);
		await step(30);
		expect(recorded).toEqual([]);
	});

	test("a step that already ran when the meter started is not known", async () => {
		const { steps, recorded, read, step } = setUp();
		steps.open([{ runId: "r1", stepId: "s1" }]);
		read(1);
		await step(0);
		read(2);
		await step(15);
		steps.open([]);
		await step(30);
		expect(recorded).toEqual([]);
	});
});
