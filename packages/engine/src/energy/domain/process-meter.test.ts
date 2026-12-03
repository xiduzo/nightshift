import { describe, expect, test } from "bun:test";
import {
	energyPerCpuMs,
	growthBySteps,
	type ProcessSample,
	treeOf,
	whOf,
} from "./process-meter";

const p = (
	pid: number,
	ppid: number,
	cpuMs: number,
	energyNj: number | null = null,
	endedCpuMs = 0,
	step: string | null = null,
): ProcessSample => ({ pid, ppid, cpuMs, endedCpuMs, energyNj, step });

const growth = (
	before: ReadonlyMap<number, ProcessSample>,
	now: readonly ProcessSample[],
) => growthBySteps(before, now).get(null);

describe("the processes of Night Shift", () => {
	test("are the daemon and every process under it, not its siblings", () => {
		const samples = [
			p(1, 0, 0),
			p(10, 1, 5),
			p(11, 10, 5),
			p(12, 11, 5),
			p(20, 1, 5),
			p(10_000, 10, 1),
		];
		const daemonTree = treeOf([...samples, p(99, 0, 9)], 10);
		expect(daemonTree.map((s) => s.pid).sort((a, b) => a - b)).toEqual([
			10, 11, 12, 10_000,
		]);
	});

	test("grow by the work since the last reading; a new process counts from zero", () => {
		const before = new Map([[10, p(10, 1, 100, 1_000)]]);
		expect(growth(before, [p(10, 1, 150, 3_000), p(11, 10, 20, 500)])).toEqual({
			cpuMs: 70,
			endedCpuMs: 0,
			energyNj: 2_500,
		});
	});

	test("without an energy counter, the growth has CPU time only", () => {
		expect(growth(new Map(), [p(10, 1, 30, null)])).toEqual({
			cpuMs: 30,
			endedCpuMs: 0,
			energyNj: null,
		});
	});

	test("a process that ended between two readings counts by the time its parent got back, less what was read of it", () => {
		const before = new Map([
			[10, p(10, 1, 100, 1_000)],
			[11, p(11, 10, 40, 400, 5)],
		]);
		expect(growth(before, [p(10, 1, 110, 1_100, 90)])).toEqual({
			cpuMs: 10,
			endedCpuMs: 45,
			energyNj: 100,
		});
	});

	test("a process that ended under a parent that also ended is not counted twice", () => {
		const before = new Map([
			[10, p(10, 1, 100)],
			[11, p(11, 10, 40)],
			[12, p(12, 11, 30)],
		]);
		expect(growth(before, [p(10, 1, 100, null, 80)])).toEqual({
			cpuMs: 0,
			endedCpuMs: 10,
			energyNj: null,
		});
	});
});

test("a reading in Wh: measured when the computer counts energy, else CPU time times the watts of a core", () => {
	expect(whOf({ cpuMs: 0, endedCpuMs: 0, energyNj: 3.6e12 }, 10)).toEqual({
		wh: 1,
		kind: "measured",
	});
	expect(
		whOf({ cpuMs: 1_800_000, endedCpuMs: 1_800_000, energyNj: null }, 10),
	).toEqual({ wh: 10, kind: "cpu" });
});

test("the time of an ended process counts at the energy per CPU time of the whole reading", () => {
	expect(
		energyPerCpuMs([
			{ cpuMs: 1_000, endedCpuMs: 0, energyNj: 1e9 },
			{ cpuMs: 1_000, endedCpuMs: 500, energyNj: 3e9 },
		]),
	).toBe(2e6);
	expect(whOf({ cpuMs: 1, endedCpuMs: 1_000, energyNj: 0 }, 10, 1.8e9)).toEqual(
		{ wh: 0.5, kind: "measured" },
	);
	expect(
		whOf({ cpuMs: 1_000, endedCpuMs: 1_000, energyNj: 1.8e12 }, 10),
	).toEqual({ wh: 1, kind: "measured" });
	expect(whOf({ cpuMs: 0, endedCpuMs: 3_600_000, energyNj: 0 }, 10)).toEqual({
		wh: 10,
		kind: "cpu",
	});
});

describe("the work of a step", () => {
	test("is the growth of the processes with its mark and of the processes under them", () => {
		const now = [
			p(10, 1, 50),
			p(20, 10, 30, null, 0, "s1"),
			p(21, 20, 7),
			p(22, 21, 3),
			p(30, 10, 4, null, 0, "s2"),
		];
		const readings = growthBySteps(new Map(), now);
		expect(readings.get("s1")?.cpuMs).toBe(40);
		expect(readings.get("s2")?.cpuMs).toBe(4);
		expect(readings.get(null)?.cpuMs).toBe(50);
	});

	test("a step process that ended counts for the step of the parent that got its time back", () => {
		const before = new Map([
			[10, p(10, 1, 50)],
			[20, p(20, 10, 30, null, 0, "s1")],
			[21, p(21, 20, 7)],
		]);
		const readings = growthBySteps(before, [
			p(10, 1, 50),
			p(20, 10, 30, null, 12, "s1"),
		]);
		expect(readings.get("s1")?.endedCpuMs).toBe(5);
		expect(readings.get(null)?.endedCpuMs).toBe(0);
	});
});
