import { describe, expect, test } from "bun:test";
import type { StepMarks } from "../../../device";
import type { ProcessMeter } from "../../application/ports";

export type MeteredChild = { pid: number; done(): void };

export type ProcessMeterUnderTest = () => Promise<{
	meter: ProcessMeter;
	root: number;
	marks: Pick<StepMarks, "mark">;
	child(): Promise<MeteredChild>;
	markedChild(stepId: string): Promise<MeteredChild>;
	shell(): Promise<MeteredChild>;
}>;

export function processMeterContract(
	name: string,
	make: ProcessMeterUnderTest,
): void {
	describe(`ProcessMeter contract: ${name}`, () => {
		test("reads the root and the processes under it", async () => {
			const { meter, root, child } = await make();
			const started = await child();
			try {
				const samples = await meter.read(root);
				const pids = samples.map((sample) => sample.pid);
				expect(pids).toContain(root);
				expect(pids).toContain(started.pid);
				for (const sample of samples) {
					expect(sample.cpuMs).toBeGreaterThanOrEqual(0);
				}
				expect(
					samples.find((sample) => sample.pid === started.pid)?.step,
				).toBeNull();
			} finally {
				started.done();
			}
		});

		test("a root that does not run gives nothing", async () => {
			const { meter } = await make();
			expect(await meter.read(2_147_483_000)).toEqual([]);
		});

		test("a process with the mark of a step in its environment gives its work to that step", async () => {
			const { meter, root, markedChild } = await make();
			const started = await markedChild("step-from-env");
			try {
				const sample = (await meter.read(root)).find(
					(one) => one.pid === started.pid,
				);
				expect(sample?.step).toBe("step-from-env");
				expect(sample?.cpuMs).toBeGreaterThan(0);
			} finally {
				started.done();
			}
		});

		test("a shell whose pid the step marks hold is that step's until the mark goes", async () => {
			const { meter, root, marks, shell } = await make();
			const started = await shell();
			try {
				const unmark = marks.mark(started.pid, "step-of-shell");
				const marked = (await meter.read(root)).find(
					(one) => one.pid === started.pid,
				);
				unmark();
				const unmarked = (await meter.read(root)).find(
					(one) => one.pid === started.pid,
				);
				expect(marked?.step).toBe("step-of-shell");
				expect(unmarked?.step).toBeNull();
			} finally {
				started.done();
			}
		});
	});
}
