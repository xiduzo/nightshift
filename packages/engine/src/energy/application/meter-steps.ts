import { treeOf } from "../domain/process-meter";
import type { StepMeter } from "../domain/step-meter";
import type { MeasuredSteps, OpenSteps, ProcessMeter } from "./ports";

export type MeterStepsPorts = {
	meter: ProcessMeter;
	steps: OpenSteps;
	measured: MeasuredSteps;
	now(): number;
};

export type MeterSteps = { rootPid: number; wattsPerCore: number };

export const meterSteps =
	(ports: MeterStepsPorts, stepMeter: StepMeter) =>
	async (request: MeterSteps): Promise<void> => {
		const at = ports.now();
		const tree = treeOf(
			await ports.meter.read(request.rootPid),
			request.rootPid,
		);
		const steps = await ports.steps.here();
		const ended = stepMeter.next({
			tree,
			steps,
			at,
			wattsPerCore: request.wattsPerCore,
		});
		for (const measured of ended) {
			await ports.measured.record(measured);
			stepMeter.written(measured);
		}
	};
