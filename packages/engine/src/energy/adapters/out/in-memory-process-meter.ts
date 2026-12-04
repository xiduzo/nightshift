import type { StepMarks } from "../../../device";
import type { ProcessMeter } from "../../application/ports";
import { type ProcessSample, treeOf } from "../../domain/process-meter";

export function inMemoryProcessMeter(
	marks: Pick<StepMarks, "stepOf">,
): ProcessMeter & {
	set(samples: ProcessSample[]): void;
} {
	let samples: ProcessSample[] = [];
	return {
		set(next) {
			samples = next;
		},
		async read(root) {
			return treeOf(samples, root).map((sample) => ({
				...sample,
				step: sample.step ?? marks.stepOf(sample.pid),
			}));
		},
	};
}
