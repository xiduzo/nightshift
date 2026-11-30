import type { StepSummary } from "../types";

type Step = Pick<StepSummary, "id" | "nodeId" | "endedAt" | "scope">;

export function runningStep<T extends Step>(
	steps: readonly T[],
): T | undefined {
	for (let i = steps.length - 1; i >= 0; i--) {
		const step = steps[i];
		if (step && step.endedAt === null) return step;
	}
	return undefined;
}

export type RerunStart<T extends Step = Step> = {
	from: "start" | "last";
	step: T;
};

export function rerunStarts<T extends Step>(
	steps: readonly T[],
): RerunStart<T>[] {
	const own = steps.filter((step) => step.scope === null);
	const first = own[0];
	const last = own.at(-1);
	if (!first || !last) return [];
	if (first.nodeId === last.nodeId) return [{ from: "last", step: last }];
	return [
		{ from: "start", step: first },
		{ from: "last", step: last },
	];
}
