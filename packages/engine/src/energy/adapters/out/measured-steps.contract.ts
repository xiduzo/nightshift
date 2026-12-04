import { describe, expect, test } from "bun:test";
import type { MeasuredSteps } from "../../application/ports";
import type { MeasuredStep } from "../../domain/step-meter";

export type MeasuredStepsUnderTest = () => Promise<{
	port: MeasuredSteps;
	recorded(): Promise<MeasuredStep[]>;
}>;

const FIRST: MeasuredStep = {
	runId: "r1",
	stepId: "s1",
	wh: 2.5,
	kind: "measured",
	from: 1_000,
	to: 16_000,
};

export function measuredStepsContract(
	name: string,
	make: MeasuredStepsUnderTest,
): void {
	describe(`MeasuredSteps contract: ${name}`, () => {
		test("keeps each step it records, in order", async () => {
			const { port, recorded } = await make();
			const second = { ...FIRST, stepId: "s2", wh: 0.5, kind: "cpu" } as const;
			await port.record(FIRST);
			await port.record(second);
			expect(await recorded()).toEqual([FIRST, second]);
		});
	});
}
