import type { StepSummary } from "../types";

export type RunTime = {
	open: number;
	waited: number;
	slept: number;
	active: number;
	going: boolean;
};

type Span = [number, number];

function without([from, to]: Span, holes: Span[]): Span[] {
	const left: Span[] = [];
	let at = from;
	for (const [holeFrom, holeTo] of holes) {
		if (holeTo <= at || holeFrom >= to) continue;
		if (holeFrom > at) left.push([at, holeFrom]);
		at = Math.max(at, holeTo);
	}
	if (at < to) left.push([at, to]);
	return left;
}

export function runTime(
	steps: readonly Pick<
		StepSummary,
		"id" | "startedAt" | "endedAt" | "gate" | "scope" | "sleeps"
	>[],
	start: number,
	now: number,
): RunTime {
	const going = steps.some((step) => step.endedAt === null);
	const end = going
		? now
		: Math.max(start, ...steps.map((step) => step.endedAt ?? 0));
	const parents = new Set(steps.map((step) => step.scope?.parentStepId));
	const gates: Span[] = [];
	const sleeps: Span[] = [];
	const busy: Span[] = [];
	for (const step of steps) {
		const stepEnd = step.endedAt ?? end;
		const slept = step.sleeps.map(
			({ from, to }): Span => [from, to ?? stepEnd],
		);
		sleeps.push(...slept);
		if (step.gate) gates.push([step.gate.openedAt, stepEnd]);
		else if (!parents.has(step.id)) {
			busy.push(...without([step.startedAt, stepEnd], slept));
		}
	}
	const points = [...new Set([...gates, ...sleeps, ...busy].flat())]
		.map((point) => Math.min(Math.max(point, start), end))
		.sort((a, b) => a - b);
	const covers = (spans: Span[], at: number) =>
		spans.some(([from, to]) => from <= at && at < to);
	let waited = 0;
	let slept = 0;
	for (let i = 1; i < points.length; i++) {
		const from = points[i - 1] as number;
		const to = points[i] as number;
		if (covers(busy, from)) continue;
		if (covers(gates, from)) waited += to - from;
		else if (covers(sleeps, from)) slept += to - from;
	}
	const open = end - start;
	return { open, waited, slept, active: open - waited - slept, going };
}
