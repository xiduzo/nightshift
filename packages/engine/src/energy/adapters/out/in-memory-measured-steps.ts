import type { MeasuredSteps } from "../../application/ports";
import type { MeasuredStep } from "../../domain/step-meter";

export function inMemoryMeasuredSteps(): MeasuredSteps & {
	recorded: MeasuredStep[];
} {
	const recorded: MeasuredStep[] = [];
	return {
		recorded,
		async record(measured) {
			recorded.push(measured);
		},
	};
}
