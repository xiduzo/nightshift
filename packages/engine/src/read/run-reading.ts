import { calledFlows } from "./called-flows";
import type { RunDetail, StepSummary } from "./views";

export type RunReading = {
	flowOf: ReadonlyMap<string, string | null>;
	failedStep: StepSummary | null;
};

const BAD = new Set<string>([
	"fail",
	"needs-input",
	"error",
	"stopped",
	"interrupted",
]);

export function runReading(
	detail: Pick<RunDetail, "flow" | "calledFlows" | "steps">,
): RunReading {
	const { steps } = detail;
	const { ranIn } = calledFlows(steps, () => detail);
	const bad = steps.filter(
		(step) =>
			step.error !== null || (step.outcome !== null && BAD.has(step.outcome)),
	);
	const parents = new Set(
		bad.flatMap((step) => (step.scope ? [step.scope.parentStepId] : [])),
	);
	return {
		flowOf: new Map(steps.map((step) => [step.id, ranIn(step)])),
		failedStep: bad.findLast((step) => !parents.has(step.id)) ?? null,
	};
}
