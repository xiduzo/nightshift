import { readdir, readFile } from "node:fs/promises";
import type { ProcessMeter } from "../../application/ports";
import { type ProcessSample, treeOf } from "../../domain/process-meter";

const TICK_MS = 10;

function sampleOf(pid: number, stat: string): ProcessSample | null {
	const close = stat.lastIndexOf(")");
	if (close < 0) return null;
	const fields = stat.slice(close + 2).split(" ");
	const ppid = Number(fields[1]);
	const utime = Number(fields[11]);
	const stime = Number(fields[12]);
	const cutime = Number(fields[13]);
	const cstime = Number(fields[14]);
	if ([ppid, utime, stime, cutime, cstime].some(Number.isNaN)) return null;
	return {
		pid,
		ppid,
		cpuMs: (utime + stime) * TICK_MS,
		endedCpuMs: (cutime + cstime) * TICK_MS,
		energyNj: null,
	};
}

export function linuxProcessMeter(proc = "/proc"): ProcessMeter {
	return {
		async read(root) {
			const pids = (await readdir(proc)).filter((name) => /^\d+$/.test(name));
			const samples = await Promise.all(
				pids.map(async (pid) => {
					try {
						return sampleOf(
							Number(pid),
							await readFile(`${proc}/${pid}/stat`, "utf8"),
						);
					} catch {
						return null;
					}
				}),
			);
			return treeOf(
				samples.filter((sample) => sample !== null),
				root,
			);
		},
	};
}
