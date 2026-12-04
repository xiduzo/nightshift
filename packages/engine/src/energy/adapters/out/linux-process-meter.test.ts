import { afterEach, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createStepMarks } from "../../../device";
import { linuxProcessMeter } from "./linux-process-meter";

let proc: string | null = null;
afterEach(async () => {
	if (proc) await rm(proc, { recursive: true, force: true });
});

async function stat(
	pid: number,
	comm: string,
	ppid: number,
	utime: number,
	stime: number,
	ended = 0,
) {
	if (!proc) throw new Error("no proc folder");
	const rest = ["S", ppid, 0, 0, 0, 0, 0, 0, 0, 0, 0, utime, stime, ended, 0];
	await mkdir(join(proc, String(pid)));
	await writeFile(
		join(proc, String(pid), "stat"),
		`${pid} (${comm}) ${rest.join(" ")}`,
	);
}

test("reads the tree under a root from /proc, a name with spaces and brackets too", async () => {
	proc = await mkdtemp(join(tmpdir(), "proc-"));
	await stat(100, "bun", 1, 50, 25, 4);
	await stat(101, "claude (agent) x", 100, 10, 0);
	await stat(200, "other", 1, 999, 999);
	await mkdir(join(proc, "self"));
	const samples = await linuxProcessMeter(createStepMarks(), proc).read(100);
	expect(samples.sort((a, b) => a.pid - b.pid)).toEqual([
		{
			pid: 100,
			ppid: 1,
			cpuMs: 750,
			endedCpuMs: 40,
			energyNj: null,
			step: null,
		},
		{
			pid: 101,
			ppid: 100,
			cpuMs: 100,
			endedCpuMs: 0,
			energyNj: null,
			step: null,
		},
	]);
});
