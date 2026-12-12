import {
	costLabel,
	KEPT_STEP_LABEL,
	type RunStatus,
	type StepSummary,
	standInLabel,
	stepName,
	stepState,
	tokensLabel,
	waitedText,
} from "@nightshift/client";

import { type Look, type StepKind, stepKind, stepLook } from "@/shared/tone";

export type TrailItem = {
	id: string;
	kind: StepKind;
	label: string;
	look: Look;
	detail?: string;
	meta?: string;
	waiting?: boolean;
};

export function trailItemOf(
	step: StepSummary,
	{
		labels,
		runStatus,
		now,
	}: {
		labels: ReadonlyMap<string, string>;
		runStatus?: RunStatus;
		now: number;
	},
): TrailItem {
	const state = stepState(step);
	const waiting = state === "waiting";
	const took = waitedText((step.endedAt ?? now) - step.startedAt);
	const cost = costLabel(step);
	const tokens = tokensLabel(step.metrics.tokens);
	const meta = waiting
		? `Waiting ${took}`
		: step.test
			? standInLabel(step.test)
			: step.keptFrom
				? KEPT_STEP_LABEL
				: [took, tokens, cost]
						.filter((part): part is string => part !== null)
						.join(" · ");
	return {
		id: step.id,
		kind: stepKind(step),
		label: stepName(step, labels),
		look: stepLook(
			{ state, outcome: step.outcome, nodeType: step.nodeType },
			runStatus,
		),
		detail: step.error ?? undefined,
		meta,
		waiting,
	};
}

export function trailItemLabel(item: TrailItem): string {
	return [
		`${item.kind.label} step ${item.label}`,
		item.look.label,
		item.detail,
		item.meta?.replaceAll(" · ", ", "),
	]
		.filter((part): part is string => part !== undefined && part !== "")
		.join(", ");
}
