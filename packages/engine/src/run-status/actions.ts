import { Refusal, type RefusalKind } from "@nightshift/refusal";

import type { RunResult, RunStatus } from "./status";

export type RunAction =
	| "stop"
	| "answer"
	| "signal"
	| "move"
	| "resume"
	| "restart"
	| "rerun";

export type RunActions = Readonly<Record<RunAction, boolean>>;

const ACTIONS: readonly RunAction[] = [
	"stop",
	"answer",
	"signal",
	"move",
	"resume",
	"restart",
	"rerun",
];

const RELAYED: ReadonlySet<RunAction> = new Set([
	"stop",
	"answer",
	"signal",
	"move",
	"resume",
]);

export const WALKED_ELSEWHERE =
	"Another device runs this run. Try again on that device.";

export const ARRIVING =
	"This run is still on its way to this computer. Try again in a moment.";

const ENDED_NOTHING_TO_STOP = "This run has ended. There is nothing to stop.";
const NO_GATE = "This run does not wait at a Gate.";
const NO_SIGNAL = "This run does not wait for that signal.";
export const STILL_RUNNING =
	"This run is still running. Stop it or wait for it to end.";
const AT_GATE =
	"This run waits at a Gate. Answer the Gate, or stop the run first.";
const ENDED_RESUME_OR_RERUN =
	"This run has ended. Resume it, or run it again from a step.";
const CHOSEN_END =
	"This run ended where its flow ends it. Run it again from a step instead.";

const NOT_AFTER_END: ReadonlySet<RunAction> = new Set([
	"resume",
	"restart",
	"move",
]);

const NOT_NOW: Record<RunAction, Partial<Record<RunStatus, string>>> = {
	stop: {
		finished: ENDED_NOTHING_TO_STOP,
		stopped: ENDED_NOTHING_TO_STOP,
		failed: ENDED_NOTHING_TO_STOP,
		interrupted: ENDED_NOTHING_TO_STOP,
	},
	answer: {
		running: NO_GATE,
		sleeping: NO_GATE,
		finished: NO_GATE,
		stopped: NO_GATE,
		failed: NO_GATE,
		interrupted: NO_GATE,
	},
	signal: {
		running: NO_SIGNAL,
		finished: NO_SIGNAL,
		stopped: NO_SIGNAL,
		failed: NO_SIGNAL,
		interrupted: NO_SIGNAL,
	},
	move: {
		running:
			"The run is in the middle of a step. Move it when it waits, sleeps or is stopped.",
		finished: "The run has ended. There is nothing to move.",
	},
	resume: {
		running: STILL_RUNNING,
		waiting: AT_GATE,
	},
	restart: {
		waiting:
			"This run waits at a Gate. Answer the Gate, or stop the run and resume it.",
		sleeping: "This run sleeps. Wake it to continue now.",
		finished: "This run has ended. Run it again from a step instead.",
		stopped: ENDED_RESUME_OR_RERUN,
		failed: ENDED_RESUME_OR_RERUN,
		interrupted: ENDED_RESUME_OR_RERUN,
	},
	rerun: {
		running: STILL_RUNNING,
		waiting: AT_GATE,
		sleeping: "This run sleeps. Stop it to run it again from a step.",
	},
};

export function whyNot(
	action: RunAction,
	status: RunStatus,
	walkedHere: boolean,
	result: RunResult | null = null,
): string | null {
	if (!walkedHere && !RELAYED.has(action)) return WALKED_ELSEWHERE;
	const ended = status === "finished" || status === "failed";
	if (result !== null && ended && NOT_AFTER_END.has(action)) return CHOSEN_END;
	return NOT_NOW[action][status] ?? null;
}

export function runActions(
	status: RunStatus,
	walkedHere: boolean,
	result: RunResult | null = null,
): RunActions {
	return Object.fromEntries(
		ACTIONS.map((action) => [
			action,
			whyNot(action, status, walkedHere, result) === null,
		]),
	) as Record<RunAction, boolean>;
}

export type RefusalRule =
	| "walked-elsewhere"
	| "arriving"
	| "not-now"
	| "gate-closed"
	| "invalid-answer"
	| "wrong-signal"
	| "unknown-node"
	| "unknown-step"
	| "join-unreachable"
	| "no-step"
	| "step-ended"
	| "walks-here"
	| "not-your-device"
	| "signed-out"
	| "walker-unreachable";

const RULE_KINDS: Record<RefusalRule, RefusalKind> = {
	"walked-elsewhere": "conflict",
	arriving: "conflict",
	"not-now": "conflict",
	"gate-closed": "conflict",
	"invalid-answer": "invalid",
	"wrong-signal": "conflict",
	"unknown-node": "invalid",
	"unknown-step": "invalid",
	"join-unreachable": "conflict",
	"no-step": "conflict",
	"step-ended": "conflict",
	"walks-here": "invalid",
	"not-your-device": "forbidden",
	"signed-out": "signed-out",
	"walker-unreachable": "unavailable",
};

export class RunRefusal extends Refusal {
	constructor(
		readonly rule: RefusalRule,
		message: string,
	) {
		super(RULE_KINDS[rule], message);
		this.name = "RunRefusal";
	}
}

export function refuseUnless(
	action: RunAction,
	status: RunStatus,
	walkedHere: boolean,
	result: RunResult | null = null,
): void {
	const why = whyNot(action, status, walkedHere, result);
	if (why === null) return;
	throw new RunRefusal(
		walkedHere || RELAYED.has(action) ? "not-now" : "walked-elsewhere",
		why,
	);
}
