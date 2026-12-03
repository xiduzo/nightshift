import { describe, expect, test } from "bun:test";
import { growth, type ProcessSample, treeOf, whOf } from "./process-meter";

const p = (
	pid: number,
	ppid: number,
	cpuMs: number,
	energyNj: number | null = null,
	endedCpuMs = 0,
): ProcessSample => ({ pid, ppid, cpuMs, endedCpuMs, energyNj });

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

test("the time of an ended process counts at the energy per CPU time that was measured with it", () => {
	expect(
		whOf({ cpuMs: 1_000, endedCpuMs: 1_000, energyNj: 1.8e12 }, 10),
	).toEqual({ wh: 1, kind: "measured" });
	expect(whOf({ cpuMs: 0, endedCpuMs: 3_600_000, energyNj: 0 }, 10)).toEqual({
		wh: 10,
		kind: "cpu",
	});
});
