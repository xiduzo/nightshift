import { type DerivedStep, type RunState, scopeKey } from "../log";
import { deriveSteps } from "./run-views";

export const OUTRUN_ERROR = "Another branch reached the Join first.";

export const ANSWER_DROPPED = "Your answer did not reach the Gate.";

export function waitingSession(run: RunState): DerivedStep | null {
	if (!run.end) return null;
	const steps = deriveSteps(run);
	if (run.end.status === "finished") {
		const last = steps.at(-1);
		return last && isAgent(run, last) && !inEndedItem(run, last) ? last : null;
	}
	const rerun = run.resumes.findLast((e) => e.payload.action === "rerun");
	const latest = new Map<string, string>();
	for (const step of steps) latest.set(placeOf(step), step.id);
	const current = (step: DerivedStep) =>
		latest.get(placeOf(step)) === step.id &&
		step.openedSeq > (rerun?.seq ?? -1) &&
		!movedOn(run, step);
	const inside = (step: DerivedStep): boolean => {
		const { scope } = step;
		if (!scope) return true;
		const caller = run.steps.get(scope.parentStepId);
		return (
			caller !== undefined &&
			current(caller) &&
			isCutShort(caller) &&
			inside(caller)
		);
	};
	return (
		steps.findLast(
			(step) =>
				isAgent(run, step) &&
				current(step) &&
				(isCutShort(step) || parkedOn(run, step)) &&
				inside(step) &&
				!inEndedItem(run, step),
		) ?? null
	);
}

export function wakesNext(
	run: RunState,
	signal?: string,
): RunState["waits"][number] | null {
	const forSignal =
		signal !== undefined
			? run.waits.find((wait) => wait.payload.signal === signal)
			: undefined;
	if (forSignal) return forSignal;
	const at = (wait: RunState["waits"][number]) =>
		wait.payload.until ?? Number.POSITIVE_INFINITY;
	return [...run.waits].sort((a, b) => at(a) - at(b))[0] ?? null;
}

export function takesPrompt(run: RunState): boolean {
	if (run.status !== "sleeping") return waitingSession(run) !== null;
	const stepId = wakesNext(run)?.stepId;
	const step = stepId ? run.steps.get(stepId) : undefined;
	return step !== undefined && isAgent(run, step);
}

const placeOf = (step: DerivedStep) =>
	`${scopeKey(step.scope)}\n${step.nodeId}`;

function isAgent(run: RunState, step: DerivedStep): boolean {
	return (
		step.nodeType === "agent" &&
		step.sessions.some(
			(s) =>
				s.harnessSessionId !== null ||
				(s.resumeSessionId !== null &&
					(parkedOn(run, step) || step.sleeps.length > 0)),
		)
	);
}

function inEndedItem(run: RunState, step: DerivedStep): boolean {
	const { scope } = step;
	const caller = scope && run.steps.get(scope.parentStepId);
	if (!scope || !caller) return false;
	const item = caller.items.findLast((i) => i.facts.id === scope.itemId);
	return item?.open === false || inEndedItem(run, caller);
}

function movedOn(run: RunState, step: DerivedStep): boolean {
	const taken = run.edges.get(scopeKey(step.scope))?.taken ?? [];
	return taken.some(
		(e) => e.payload.from === step.nodeId && e.seq > step.openedSeq,
	);
}

function isCutShort(step: DerivedStep): boolean {
	if (step.error === OUTRUN_ERROR) return false;
	return (
		step.outcome === null ||
		step.outcome === "stopped" ||
		step.outcome === "error" ||
		step.outcome === "interrupted"
	);
}

function parkedOn(run: RunState, step: DerivedStep): boolean {
	const end = step.openings.at(-1)?.end;
	return run.ends.some(
		(e) => end != null && e.seq > end.seq && e.payload.node === step.nodeId,
	);
}
