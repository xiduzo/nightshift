import { describe, expect, test } from "bun:test";
import type { ProcessSample } from "./process-meter";
import {
	createStepMeter,
	type MeasuredStep,
	type OpenStep,
} from "./step-meter";

const NJ_PER_WH = 3.6e12;

function sample(
	pid: number,
	ppid: number,
	wh: number,
	step: string | null = null,
): ProcessSample {
	return {
		pid,
		ppid,
		cpuMs: 0,
		endedCpuMs: 0,
		energyNj: wh * NJ_PER_WH,
		step,
	};
}

function setUp() {
	const meter = createStepMeter();
	const recorded: MeasuredStep[] = [];
	let tree: ProcessSample[] = [];
	let steps: OpenStep[] = [];
	return {
		recorded,
		open(next: OpenStep[]) {
			steps = next;
		},
		read(wh: number, child: number | null = null) {
			tree = [
				sample(10, 1, wh),
				...(child === null ? [] : [sample(11, 10, child)]),
			];
		},
		readMarked(
			daemon: number,
			marked: readonly [pid: number, wh: number, step: string][],
		) {
			tree = [
				sample(10, 1, daemon),
				...marked.map(([pid, wh, step]) => sample(pid, 10, wh, step)),
			];
		},
		step(at: number) {
			for (const ended of meter.next({ tree, steps, at, wattsPerCore: 10 })) {
				recorded.push(ended);
				meter.written(ended);
			}
		},
	};
}

describe("the energy of a step on this computer", () => {
	test("is the growth of Night Shift and its processes while the step is the only one", () => {
		const { open, recorded, read, step } = setUp();
		read(1);
		step(0);
		open([{ runId: "r1", stepId: "s1" }]);
		read(1.5, 2);
		step(15);
		read(2, 3);
		step(30);
		open([]);
		step(45);
		expect(recorded).toEqual([
			{ runId: "r1", stepId: "s1", wh: 4, kind: "measured", from: 0, to: 45 },
		]);
	});

	test("two steps at once each get the work of their own processes, and not the work of Night Shift", () => {
		const { open, recorded, readMarked, step } = setUp();
		readMarked(1, [
			[20, 0, "s1"],
			[30, 0, "s2"],
		]);
		step(0);
		open([
			{ runId: "r1", stepId: "s1" },
			{ runId: "r2", stepId: "s2" },
		]);
		readMarked(3, [
			[20, 2, "s1"],
			[30, 0.5, "s2"],
			[31, 0.25, "s2"],
		]);
		step(15);
		open([]);
		step(30);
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

	test("two steps without marks share the computer, so neither gets a figure", () => {
		const { open, recorded, read, step } = setUp();
		read(1);
		step(0);
		open([
			{ runId: "r1", stepId: "s1" },
			{ runId: "r2", stepId: "s2" },
		]);
		read(2);
		step(15);
		open([]);
		step(30);
		expect(recorded).toEqual([]);
	});

	test("a step that already ran when the meter started is not known", () => {
		const { open, recorded, read, step } = setUp();
		open([{ runId: "r1", stepId: "s1" }]);
		read(1);
		step(0);
		read(2);
		step(15);
		open([]);
		step(30);
		expect(recorded).toEqual([]);
	});

	test("a figure from the processor alone makes the whole step a processor figure", () => {
		const meter = createStepMeter();
		const recorded: MeasuredStep[] = [];
		const cpu = (cpuMs: number): ProcessSample => ({
			pid: 10,
			ppid: 1,
			cpuMs,
			endedCpuMs: 0,
			energyNj: null,
			step: null,
		});
		const tick = (at: number, tree: ProcessSample[], steps: OpenStep[]) => {
			for (const ended of meter.next({ tree, steps, at, wattsPerCore: 360 })) {
				recorded.push(ended);
				meter.written(ended);
			}
		};
		const s1 = { runId: "r1", stepId: "s1" };
		tick(0, [cpu(0)], []);
		tick(15, [cpu(10_000)], [s1]);
		tick(30, [cpu(20_000)], []);
		expect(recorded).toEqual([
			{ runId: "r1", stepId: "s1", wh: 1, kind: "cpu", from: 0, to: 30 },
		]);
	});

	test("a step that is not written yet comes again with the next reading", () => {
		const meter = createStepMeter();
		const s1 = { runId: "r1", stepId: "s1" };
		const tree = (wh: number) => [sample(10, 1, wh)];
		const read = (at: number, wh: number, steps: OpenStep[]) =>
			meter.next({ tree: tree(wh), steps, at, wattsPerCore: 10 });
		read(0, 1, []);
		read(15, 2, [s1]);
		const ended = read(30, 2, []);
		const again = read(45, 2, []);
		expect(again).toEqual(ended);
		expect(again).toEqual([
			{ ...s1, wh: 1, kind: "measured", from: 0, to: 30 },
		]);
		for (const step of again) meter.written(step);
		expect(read(60, 2, [])).toEqual([]);
	});
});
