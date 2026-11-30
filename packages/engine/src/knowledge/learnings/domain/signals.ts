import type { Flow, FlowNodeType } from "@nightshift/flows";
import { PATTERN_RUNS, sameAnswer } from "../../../run-status";

export type LearningStep = {
	id: string;
	nodeId: string;
	nodeType: FlowNodeType;
	visit: number;
	startedAt: number;
	endedAt: number | null;
	outcome: string | null;
	outputs: Record<string, unknown>;
	error: string | null;
	scope: { parentStepId: string; itemId: string | null } | null;
	gate: { question: string } | null;
};

export type LearningStepIn = {
	reason: string;
	at: number;
	planned?: boolean;
	nodeId?: string;
};

export type LearningRun = {
	id: string;
	flowName: string | null;
	status: string;
	reason: string | null;
	flow: Flow;
	calledFlows: Record<string, Flow>;
	steps: readonly LearningStep[];
	neededYou?: readonly LearningStepIn[];
	test?: unknown;
};

export type LearningSignal =
	| {
			kind: "fixed";
			nodeId: string;
			failedStepId: string;
			fixedStepId: string;
	  }
	| {
			kind: "fixed-since";
			nodeId: string;
			previousRunId: string;
			previousStepId: string;
			fixedStepId: string;
	  }
	| {
			kind: "same-failure";
			nodeId: string;
			stepId: string;
			previousRunId: string;
			previousStepId: string;
	  }
	| { kind: "asked"; nodeId: string; stepId: string }
	| {
			kind: "gate-reason";
			nodeId: string;
			stepId: string;
			choice: string;
			note: string;
	  }
	| {
			kind: "repeated-failure";
			nodeId: string;
			stepId: string;
			times: number;
			of: number;
	  }
	| {
			kind: "same-answer";
			nodeId: string;
			stepId: string;
			choice: string;
			times: number;
			of: number;
	  };

const REPEAT_RUNS = 5;
const REPEAT_FAILURES = 3;

const FAILED = new Set(["fail", "error"]);

const CUT_SHORT = new Set(["stopped", "interrupted"]);

export function failedStep(step: LearningStep): boolean {
	return step.outcome !== null && FAILED.has(step.outcome);
}

function heldStep(step: LearningStep): boolean {
	return (
		step.outcome !== null &&
		!FAILED.has(step.outcome) &&
		!CUT_SHORT.has(step.outcome) &&
		step.outcome !== "needs-input" &&
		step.error === null
	);
}

function nodeKey(run: LearningRun, step: LearningStep): string {
	if (step.scope === null) return `/${step.nodeId}`;
	for (const [name, flow] of Object.entries(run.calledFlows)) {
		if (flow.nodes.some((node) => node.id === step.nodeId)) {
			return `${name}/${step.nodeId}`;
		}
	}
	return `?/${step.nodeId}`;
}

export function failedAt(run: LearningRun): LearningStep | null {
	const failed = run.steps.filter(failedStep);
	const parents = new Set(
		failed.flatMap((step) => (step.scope ? [step.scope.parentStepId] : [])),
	);
	return failed.findLast((step) => !parents.has(step.id)) ?? null;
}

function noteOf(step: LearningStep): string {
	const note = step.outputs.note;
	return typeof note === "string" ? note.trim() : "";
}

function personAnswered(run: LearningRun, step: LearningStep) {
	const next = run.steps.find(
		(other) => other.nodeId === step.nodeId && other.startedAt > step.startedAt,
	);
	const until = next?.startedAt ?? Number.POSITIVE_INFINITY;
	return (run.neededYou ?? []).find(
		(act) =>
			(act.reason === "gate" || act.reason === "ask") &&
			act.nodeId === step.nodeId &&
			act.at >= step.startedAt &&
			act.at < until,
	);
}

export function answeredGates(run: LearningRun): LearningStep[] {
	const seen = new Set<string>();
	return run.steps.filter((step) => {
		if (step.nodeType !== "decision" || !step.gate || !step.outcome) {
			return false;
		}
		const key = nodeKey(run, step);
		if (seen.has(key) || !personAnswered(run, step)) return false;
		seen.add(key);
		return true;
	});
}

function failuresAt(runs: readonly LearningRun[], key: string): number {
	return runs.filter((each) => {
		const failed = failedAt(each);
		return failed !== null && nodeKey(each, failed) === key;
	}).length;
}

function answersAt(
	runs: readonly LearningRun[],
	key: string,
): Map<string, number> {
	const answers = new Map<string, number>();
	for (const each of runs) {
		for (const step of each.steps) {
			if (
				step.gate &&
				step.outcome &&
				nodeKey(each, step) === key &&
				personAnswered(each, step)
			) {
				answers.set(step.outcome, (answers.get(step.outcome) ?? 0) + 1);
			}
		}
	}
	return answers;
}

function repeatedFailure(
	run: LearningRun,
	step: LearningStep,
	earlier: readonly LearningRun[],
): LearningSignal | null {
	const before = earlier.slice(0, REPEAT_RUNS - 1);
	const times = 1 + failuresAt(before, nodeKey(run, step));
	if (times < REPEAT_FAILURES) return null;
	return {
		kind: "repeated-failure",
		nodeId: step.nodeId,
		stepId: step.id,
		times,
		of: before.length + 1,
	};
}

function sameAnswers(
	run: LearningRun,
	earlier: readonly LearningRun[],
): LearningSignal[] {
	const window = [run, ...earlier.slice(0, PATTERN_RUNS - 1)];
	return answeredGates(run).flatMap((gate): LearningSignal[] => {
		const same = sameAnswer(answersAt(window, nodeKey(run, gate)));
		return same
			? [{ kind: "same-answer", nodeId: gate.nodeId, stepId: gate.id, ...same }]
			: [];
	});
}

export function patternHeldBefore(
	run: LearningRun,
	signal: LearningSignal,
	earlier: readonly LearningRun[],
): boolean {
	if (signal.kind !== "repeated-failure" && signal.kind !== "same-answer") {
		return false;
	}
	const step = run.steps.find((each) => each.id === signal.stepId);
	if (!step) return false;
	const key = nodeKey(run, step);
	if (signal.kind === "repeated-failure") {
		return failuresAt(earlier.slice(0, REPEAT_RUNS), key) >= REPEAT_FAILURES;
	}
	const last = earlier.findIndex((each) => answersAt([each], key).size > 0);
	if (last === -1) return false;
	const window = earlier.slice(last, last + PATTERN_RUNS);
	return sameAnswer(answersAt(window, key)) !== null;
}

export function learningSignals(
	run: LearningRun,
	earlier: readonly LearningRun[],
): LearningSignal[] {
	if (run.test !== undefined) return [];
	const previous = earlier[0] ?? null;
	const signals: LearningSignal[] = [];
	const open = new Map<string, LearningStep>();
	for (const step of run.steps) {
		const key = nodeKey(run, step);
		if (failedStep(step)) {
			if (!open.has(key)) open.set(key, step);
		} else if (heldStep(step) && open.has(key)) {
			const failed = open.get(key) as LearningStep;
			open.delete(key);
			signals.push({
				kind: "fixed",
				nodeId: step.nodeId,
				failedStepId: failed.id,
				fixedStepId: step.id,
			});
		}
		if (step.outcome === "needs-input") {
			signals.push({ kind: "asked", nodeId: step.nodeId, stepId: step.id });
			continue;
		}
		const answered = step.gate ? personAnswered(run, step) : undefined;
		if (!answered) continue;
		const note = noteOf(step);
		if (step.nodeType === "decision" && note !== "" && step.outcome) {
			signals.push({
				kind: "gate-reason",
				nodeId: step.nodeId,
				stepId: step.id,
				choice: step.outcome,
				note,
			});
		} else if (step.nodeType === "agent" || answered.planned === false) {
			signals.push({ kind: "asked", nodeId: step.nodeId, stepId: step.id });
		}
	}
	const before = previous ? failedAt(previous) : null;
	const now = failedAt(run);
	if (previous && before) {
		const key = nodeKey(previous, before);
		if (now && nodeKey(run, now) === key) {
			signals.push({
				kind: "same-failure",
				nodeId: now.nodeId,
				stepId: now.id,
				previousRunId: previous.id,
				previousStepId: before.id,
			});
		} else {
			const fixed = run.steps.find(
				(step) => heldStep(step) && nodeKey(run, step) === key,
			);
			const fixedHere = signals.some(
				(signal) => signal.kind === "fixed" && signal.nodeId === before.nodeId,
			);
			if (fixed && !fixedHere) {
				signals.push({
					kind: "fixed-since",
					nodeId: fixed.nodeId,
					previousRunId: previous.id,
					previousStepId: before.id,
					fixedStepId: fixed.id,
				});
			}
		}
	}
	const repeated = now ? repeatedFailure(run, now, earlier) : null;
	if (repeated) signals.push(repeated);
	signals.push(...sameAnswers(run, earlier));
	return signals;
}
