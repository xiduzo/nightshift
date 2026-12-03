import type {
	MeasuredSteps,
	OpenSteps,
	ProcessMeter,
} from "../../application/ports";
import { type ProcessSample, treeOf } from "../../domain/process-meter";

export function inMemoryProcessMeter(): ProcessMeter & {
	set(samples: ProcessSample[]): void;
} {
	let samples: ProcessSample[] = [];
	return {
		set(next) {
			samples = next;
		},
		async read(root) {
			return treeOf(samples, root);
		},
	};
}

export function inMemoryOpenSteps(): OpenSteps & {
	open(steps: { runId: string; stepId: string }[]): void;
} {
	let steps: { runId: string; stepId: string }[] = [];
	return {
		open(next) {
			steps = next;
		},
		async here() {
			return steps;
		},
	};
}

export function inMemoryMeasuredSteps(): MeasuredSteps & {
	recorded: Parameters<MeasuredSteps["record"]>[0][];
} {
	const recorded: Parameters<MeasuredSteps["record"]>[0][] = [];
	return {
		recorded,
		async record(measured) {
			recorded.push(measured);
		},
	};
}
