import { createStepMarks } from "../../../device";
import { darwinProcessMeter } from "./darwin-process-meter";
import { inMemoryProcessMeter } from "./in-memory-process-meter";
import { linuxProcessMeter } from "./linux-process-meter";
import { processMeterContract } from "./process-meter.contract";

const ROOT = process.pid;

function spawnChild() {
	const child = Bun.spawn(["sleep", "5"]);
	return { pid: child.pid, done: () => child.kill() };
}

if (process.platform === "darwin") {
	processMeterContract("darwin", async () => ({
		meter: darwinProcessMeter(createStepMarks()),
		root: ROOT,
		child: async () => spawnChild(),
	}));
}

if (process.platform === "linux") {
	processMeterContract("linux", async () => ({
		meter: linuxProcessMeter(createStepMarks()),
		root: ROOT,
		child: async () => spawnChild(),
	}));
}

processMeterContract("in memory", async () => {
	const meter = inMemoryProcessMeter();
	return {
		meter,
		root: 1,
		child: async () => {
			meter.set([
				{
					pid: 1,
					ppid: 0,
					cpuMs: 10,
					endedCpuMs: 0,
					energyNj: null,
					step: null,
				},
				{
					pid: 2,
					ppid: 1,
					cpuMs: 5,
					endedCpuMs: 0,
					energyNj: null,
					step: null,
				},
			]);
			return { pid: 2, done: () => {} };
		},
	};
});
