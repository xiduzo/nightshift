import { describe, expect, test } from "bun:test";
import type { ProcessMeter } from "../../application/ports";

export type ProcessMeterUnderTest = () => Promise<{
	meter: ProcessMeter;
	root: number;
	child(): Promise<{ pid: number; done(): void }>;
}>;

export function processMeterContract(
	name: string,
	make: ProcessMeterUnderTest,
): void {
	describe(`ProcessMeter contract: ${name}`, () => {
		test("reads the root and the processes under it", async () => {
			const { meter, root, child } = await make();
			const started = await child();
			const samples = await meter.read(root);
			started.done();
			const pids = samples.map((sample) => sample.pid);
			expect(pids).toContain(root);
			expect(pids).toContain(started.pid);
			for (const sample of samples) {
				expect(sample.cpuMs).toBeGreaterThanOrEqual(0);
			}
		});

		test("a root that does not run gives nothing", async () => {
			const { meter } = await make();
			expect(await meter.read(2_147_483_000)).toEqual([]);
		});
	});
}
