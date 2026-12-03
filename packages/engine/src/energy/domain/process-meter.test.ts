import { describe, expect, test } from "bun:test";
import { growth, type ProcessSample, treeOf, whOf } from "./process-meter";

const p = (
	pid: number,
	ppid: number,
	cpuMs: number,
	energyNj: number | null = null,
): ProcessSample => ({ pid, ppid, cpuMs, energyNj });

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
			energyNj: 2_500,
		});
	});

	test("without an energy counter, the growth has CPU time only", () => {
		expect(growth(new Map(), [p(10, 1, 30, null)])).toEqual({
			cpuMs: 30,
			energyNj: null,
		});
	});
});

test("a reading in Wh: measured when the computer counts energy, else CPU time times the watts of a core", () => {
	expect(whOf({ cpuMs: 0, energyNj: 3.6e12 }, 10)).toEqual({
		wh: 1,
		kind: "measured",
	});
	expect(whOf({ cpuMs: 3_600_000, energyNj: null }, 10)).toEqual({
		wh: 10,
		kind: "cpu",
	});
});
