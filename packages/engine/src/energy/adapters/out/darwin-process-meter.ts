import { dlopen, FFIType, ptr } from "bun:ffi";
import type { ProcessMeter } from "../../application/ports";
import { type ProcessSample, treeOf } from "../../domain/process-meter";

const RUSAGE_INFO_V6 = 6;
const FIELD = (index: number) => 16 + 8 * index;
const USER_TIME = 0;
const SYSTEM_TIME = 1;
const CHILD_USER_TIME = 10;
const CHILD_SYSTEM_TIME = 11;
const ENERGY_NJ = 40;

type Libc = {
	usage(pid: number, buffer: BigUint64Array): number;
	nsPerTick: number;
};

function openLibc(): Libc {
	const lib = dlopen("/usr/lib/libSystem.B.dylib", {
		proc_pid_rusage: {
			args: [FFIType.i32, FFIType.i32, FFIType.ptr],
			returns: FFIType.i32,
		},
		mach_timebase_info: { args: [FFIType.ptr], returns: FFIType.i32 },
	});
	const timebase = new Uint32Array(2);
	lib.symbols.mach_timebase_info(ptr(timebase));
	const numer = timebase[0] ?? 1;
	const denom = timebase[1] ?? 1;
	return {
		usage: (pid, buffer) =>
			lib.symbols.proc_pid_rusage(pid, RUSAGE_INFO_V6, ptr(buffer)),
		nsPerTick: denom === 0 ? 1 : numer / denom,
	};
}

async function processList(): Promise<{ pid: number; ppid: number }[]> {
	const ps = Bun.spawn(["ps", "-A", "-o", "pid=,ppid="], { stdout: "pipe" });
	const text = await new Response(ps.stdout).text();
	return text.split("\n").flatMap((line) => {
		const [pid, ppid] = line.trim().split(/\s+/).map(Number);
		return pid && ppid !== undefined && !Number.isNaN(ppid)
			? [{ pid, ppid }]
			: [];
	});
}

export function darwinProcessMeter(): ProcessMeter {
	let libc: Libc | null = null;
	return {
		async read(root) {
			libc ??= openLibc();
			const tree = treeOf(
				(await processList()).map((one) => ({
					...one,
					cpuMs: 0,
					endedCpuMs: 0,
					energyNj: null,
				})),
				root,
			);
			const buffer = new BigUint64Array(64);
			const view = new DataView(buffer.buffer);
			const field = (index: number) =>
				Number(view.getBigUint64(FIELD(index), true));
			return tree.flatMap((one): ProcessSample[] => {
				if (libc?.usage(one.pid, buffer) !== 0) return [];
				const msOf = (ticks: number) => (ticks * (libc?.nsPerTick ?? 1)) / 1e6;
				return [
					{
						pid: one.pid,
						ppid: one.ppid,
						cpuMs: msOf(field(USER_TIME) + field(SYSTEM_TIME)),
						endedCpuMs: msOf(field(CHILD_USER_TIME) + field(CHILD_SYSTEM_TIME)),
						energyNj: field(ENERGY_NJ),
					},
				];
			});
		},
	};
}
