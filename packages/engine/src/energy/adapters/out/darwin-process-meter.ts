import { dlopen, FFIType, ptr } from "bun:ffi";
import { STEP_MARK_ENV, type StepMarks } from "../../../device";
import type { ProcessMeter } from "../../application/ports";
import { type ProcessSample, treeOf } from "../../domain/process-meter";

const RUSAGE_INFO_V6 = 6;
const FIELD = (index: number) => 16 + 8 * index;
const USER_TIME = 0;
const SYSTEM_TIME = 1;
const CHILD_USER_TIME = 10;
const CHILD_SYSTEM_TIME = 11;
const ENERGY_NJ = 40;
const CTL_KERN = 1;
const KERN_PROCARGS2 = 49;
const ARGS_BYTES = 256 * 1024;
const MARK = `${STEP_MARK_ENV}=`;

type Libc = {
	usage(pid: number, buffer: BigUint64Array): number;
	args(pid: number, buffer: Uint8Array): number | null;
	nsPerTick: number;
};

function markIn(buffer: Uint8Array, length: number): string | null {
	if (length < 4) return null;
	const argc = new DataView(buffer.buffer).getInt32(0, true);
	const parts = new TextDecoder()
		.decode(buffer.subarray(4, length))
		.split("\0")
		.filter((part) => part !== "");
	const found = parts.slice(1 + argc).find((part) => part.startsWith(MARK));
	return found ? found.slice(MARK.length) : null;
}

function openLibc(): Libc {
	const lib = dlopen("/usr/lib/libSystem.B.dylib", {
		proc_pid_rusage: {
			args: [FFIType.i32, FFIType.i32, FFIType.ptr],
			returns: FFIType.i32,
		},
		mach_timebase_info: { args: [FFIType.ptr], returns: FFIType.i32 },
		sysctl: {
			args: [
				FFIType.ptr,
				FFIType.u32,
				FFIType.ptr,
				FFIType.ptr,
				FFIType.ptr,
				FFIType.u64,
			],
			returns: FFIType.i32,
		},
	});
	const timebase = new Uint32Array(2);
	lib.symbols.mach_timebase_info(ptr(timebase));
	const numer = timebase[0] ?? 1;
	const denom = timebase[1] ?? 1;
	return {
		usage: (pid, buffer) =>
			lib.symbols.proc_pid_rusage(pid, RUSAGE_INFO_V6, ptr(buffer)),
		args: (pid, buffer) => {
			const name = new Int32Array([CTL_KERN, KERN_PROCARGS2, pid]);
			const size = new BigUint64Array([BigInt(buffer.length)]);
			const failed = lib.symbols.sysctl(
				ptr(name),
				name.length,
				ptr(buffer),
				ptr(size),
				null,
				0,
			);
			return failed === 0 ? Number(size[0]) : null;
		},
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

export function darwinProcessMeter(
	marks: Pick<StepMarks, "stepOf">,
): ProcessMeter {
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
					step: null,
				})),
				root,
			);
			const buffer = new BigUint64Array(64);
			const args = new Uint8Array(ARGS_BYTES);
			const markOf = (pid: number) => {
				const length = libc?.args(pid, args) ?? null;
				return (
					(length === null ? null : markIn(args, length)) ?? marks.stepOf(pid)
				);
			};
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
						step: markOf(one.pid),
					},
				];
			});
		},
	};
}
