import {
	flowLabel,
	hasEnded,
	nodeLabels,
	openGates,
	type RunDetail,
	type RunStatus,
	runningSteps,
	statusOf,
	stepName,
	stepPosition,
} from "../runs";
import { type GlanceTone, glanceTone } from "./tone";

export type RunProgress = {
	runId: string;
	flow: string;
	status: RunStatus;
	statusText: string;
	tone: GlanceTone;
	step: string | null;
	position: string;
	fraction: number;
	ended: boolean;
	startedAt: number;
	endedAt: number | null;
	deadlineAt: number | null;
};

export function runProgress(
	run: Pick<
		RunDetail,
		| "id"
		| "flowName"
		| "status"
		| "result"
		| "steps"
		| "flow"
		| "calledFlows"
		| "createdAt"
		| "endedAt"
	>,
): RunProgress {
	const ended = hasEnded(run.status) && run.status !== "interrupted";
	const { at, of } = stepPosition(run.steps, run.flow);
	const top = run.steps.filter((step) => step.scope === null);
	const running = ended ? [] : runningSteps(top);
	const labels = nodeLabels(run);
	const total = Math.max(of, 1);
	const position = ended
		? `Ran ${at} of ${of} ${of === 1 ? "step" : "steps"}`
		: at === 0
			? "Starting"
			: `Step ${Math.min(at, of)} of ${of}`;
	const fraction = run.status === "finished" ? 1 : Math.min(at, total) / total;
	return {
		runId: run.id,
		flow: flowLabel(run),
		status: run.status,
		statusText: statusOf(run).word,
		tone: glanceTone(run.status),
		step:
			running.length > 0
				? running.map((step) => stepName(step, labels)).join(" and ")
				: null,
		position,
		fraction,
		ended,
		startedAt: run.createdAt,
		endedAt: ended ? run.endedAt : null,
		deadlineAt:
			run.status === "waiting"
				? (openGates(top).find((step) => step.gate?.deadline)?.gate?.deadline
						?.at ?? null)
				: null,
	};
}

export function sameProgress(a: RunProgress, b: RunProgress): boolean {
	return (
		a.runId === b.runId &&
		a.flow === b.flow &&
		a.status === b.status &&
		a.statusText === b.statusText &&
		a.step === b.step &&
		a.position === b.position &&
		a.fraction === b.fraction &&
		a.endedAt === b.endedAt &&
		a.deadlineAt === b.deadlineAt
	);
}
