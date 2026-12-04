import {
	createStepMarks,
	STEP_MARK_ENV,
	type StepMarks,
} from "../../../device";
import type { ProcessMeter } from "../../application/ports";
import type { ProcessSample } from "../../domain/process-meter";
import { darwinProcessMeter } from "./darwin-process-meter";
import { inMemoryProcessMeter } from "./in-memory-process-meter";
import { linuxProcessMeter } from "./linux-process-meter";
import {
	type MeteredChild,
	type ProcessMeterUnderTest,
	processMeterContract,
} from "./process-meter.contract";

const READY_WITHIN_MS = 5_000;
const BUSY_THEN_WAIT = [
	"const end = performance.now() + 100;",
	"while (performance.now() < end) {}",
	"console.log('ready');",
	"setTimeout(() => {}, 10_000);",
].join(" ");

function unmarkedEnv(): Record<string, string | undefined> {
	const { [STEP_MARK_ENV]: _mark, ...env } = process.env;
	return env;
}

async function spawnReady(
	command: string[],
	env: Record<string, string | undefined>,
): Promise<MeteredChild> {
	const child = Bun.spawn(command, {
		env,
		stdin: "pipe",
		stdout: "pipe",
		stderr: "ignore",
	});
	const late = setTimeout(() => child.kill(), READY_WITHIN_MS);
	const reader = child.stdout.getReader();
	await reader.read();
	clearTimeout(late);
	reader.releaseLock();
	return { pid: child.pid, done: () => child.kill() };
}

function realChildren(): Omit<
	Awaited<ReturnType<ProcessMeterUnderTest>>,
	"meter" | "root" | "marks"
> {
	return {
		child: () =>
			spawnReady([process.execPath, "-e", BUSY_THEN_WAIT], unmarkedEnv()),
		markedChild: (stepId) =>
			spawnReady([process.execPath, "-e", BUSY_THEN_WAIT], {
				...unmarkedEnv(),
				[STEP_MARK_ENV]: stepId,
			}),
		shell: () =>
			spawnReady(["/bin/sh", "-c", "echo ready; read line"], unmarkedEnv()),
	};
}

function onThisComputer(
	meterOf: (marks: StepMarks) => ProcessMeter,
): ProcessMeterUnderTest {
	return async () => {
		const marks = createStepMarks();
		return {
			meter: meterOf(marks),
			root: process.pid,
			marks,
			...realChildren(),
		};
	};
}

if (process.platform === "darwin") {
	processMeterContract("darwin", onThisComputer(darwinProcessMeter));
}

if (process.platform === "linux") {
	processMeterContract(
		"linux",
		onThisComputer((marks) => linuxProcessMeter(marks)),
	);
}

processMeterContract("in memory", async () => {
	const marks = createStepMarks();
	const meter = inMemoryProcessMeter(marks);
	const samples: ProcessSample[] = [
		{ pid: 1, ppid: 0, cpuMs: 10, endedCpuMs: 0, energyNj: null, step: null },
	];
	const add = (step: string | null): MeteredChild => {
		const pid = samples.length + 1;
		samples.push({
			pid,
			ppid: 1,
			cpuMs: 5,
			endedCpuMs: 0,
			energyNj: null,
			step,
		});
		meter.set([...samples]);
		return { pid, done: () => {} };
	};
	return {
		meter,
		root: 1,
		marks,
		child: async () => add(null),
		markedChild: async (stepId) => add(stepId),
		shell: async () => add(null),
	};
});
