import {
	growth,
	type MeasuredKind,
	type ProcessSample,
	treeOf,
	whOf,
} from "../domain/process-meter";
import type { MeasuredSteps, OpenSteps, ProcessMeter } from "./ports";

export type MeterStepsPorts = {
	meter: ProcessMeter;
	steps: OpenSteps;
	measured: MeasuredSteps;
	now(): number;
};

export type MeterSteps = { rootPid: number; wattsPerCore: number };

type Tally = {
	runId: string;
	wh: number;
	kind: MeasuredKind;
	from: number;
	shared: boolean;
};

export const meterSteps = (ports: MeterStepsPorts) => {
	let before: Map<number, ProcessSample> | null = null;
	let lastAt: number | null = null;
	const open = new Map<string, Tally>();
	return async (request: MeterSteps): Promise<void> => {
		const at = ports.now();
		const tree = treeOf(
			await ports.meter.read(request.rootPid),
			request.rootPid,
		);
		const steps = await ports.steps.here();
		const reading =
			before === null ? null : whOf(growth(before, tree), request.wattsPerCore);
		for (const step of steps) {
			const tally = open.get(step.stepId) ?? {
				runId: step.runId,
				wh: 0,
				kind: reading?.kind ?? "measured",
				from: lastAt ?? at,
				shared: reading === null,
			};
			if (reading && steps.length === 1) {
				tally.wh += reading.wh;
				if (reading.kind === "cpu") tally.kind = "cpu";
			} else {
				tally.shared = true;
			}
			open.set(step.stepId, tally);
		}
		const running = new Set(steps.map((step) => step.stepId));
		for (const [stepId, tally] of open) {
			if (running.has(stepId)) continue;
			open.delete(stepId);
			if (tally.shared || tally.wh <= 0) continue;
			await ports.measured.record({
				runId: tally.runId,
				stepId,
				wh: tally.wh,
				kind: tally.kind,
				from: tally.from,
				to: at,
			});
		}
		before = new Map(tree.map((sample) => [sample.pid, sample]));
		lastAt = at;
	};
};
