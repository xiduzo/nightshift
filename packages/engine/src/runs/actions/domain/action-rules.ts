import {
	RunRefusal,
	type RunResult,
	type RunStatus,
	refuseUnless,
	whyNot,
} from "../../../run-status";

export const RESUME_ON_ITS_WAY =
	"A resume of this run is already on its way to the device that runs it.";

export function refusePrompt(takesPrompt: boolean): void {
	if (takesPrompt) return;
	throw new RunRefusal(
		"not-now",
		"No agent waits for a prompt in this run now. To continue the run, remove the prompt.",
	);
}

export function refuseSignal(
	run: {
		status: RunStatus;
		waits: readonly { payload: { signal?: string } }[];
	},
	name: string,
): void {
	refuseUnless("signal", run.status, true);
	if (!run.waits.some((wait) => wait.payload.signal === name)) {
		throw new RunRefusal(
			"wrong-signal",
			"This run does not wait for that signal.",
		);
	}
}

export function refuseRelease(
	run: { holds: readonly { kind: string; name?: string }[] },
	name: string,
): void {
	if (!run.holds.some((hold) => hold.kind === "lease" && hold.name === name)) {
		throw new RunRefusal(
			"not-now",
			`This run does not hold the lease "${name}" now.`,
		);
	}
}

export function refuseRestart(
	run: { status: RunStatus; end: { result: RunResult | null } | null },
	steps: readonly { id: string; endedAt: number | null }[],
	stepId: string | undefined,
): void {
	refuseUnless("restart", run.status, true, run.end?.result);
	const open = steps.filter((s) => s.endedAt === null);
	if (open.length === 0) {
		throw new RunRefusal(
			"no-step",
			"No step runs right now. Try again when the next step starts.",
		);
	}
	if (stepId !== undefined && !open.some((s) => s.id === stepId)) {
		throw new RunRefusal(
			"step-ended",
			"That step has ended. Restart the step that runs now.",
		);
	}
}

export function takenOverBefore(
	run: {
		walk: { seq: number } | null;
		takeOvers: readonly {
			seq: number;
			stepId: string | null;
			payload: { by: string | null };
		}[];
	},
	stepId: string,
	by: string | null,
): boolean {
	const walkFrom = run.walk?.seq ?? Number.NEGATIVE_INFINITY;
	return run.takeOvers.some(
		(taken) =>
			taken.seq > walkFrom &&
			taken.stepId === stepId &&
			taken.payload.by === by,
	);
}

export function stopAfterStepEvent(
	run: { status: RunStatus; stopAfterStep: boolean },
	after: boolean,
): "StopAfterStepRequested" | "StopAfterStepCancelled" | null {
	if (whyNot("stop", run.status, true) !== null) return null;
	if (run.stopAfterStep === after) return null;
	return after ? "StopAfterStepRequested" : "StopAfterStepCancelled";
}

export function stopTravels(run: { status: RunStatus }): boolean {
	return whyNot("stop", run.status, false) === null;
}
