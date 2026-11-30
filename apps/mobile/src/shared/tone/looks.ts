import {
	type RunResult,
	type RunStatus,
	type StatusKey,
	type StepState,
	type StepSummary,
	statusOf,
	stepOutcomeLabel,
} from "@nightshift/client";
import { DECISION_LABEL, NODE_TYPE_LABEL } from "@nightshift/flows";

export type Tone =
	| "running"
	| "waiting"
	| "sleeping"
	| "finished"
	| "stopped"
	| "failed"
	| "interrupted"
	| "pass"
	| "fail"
	| "needs-input"
	| "label"
	| "neutral";

export type StatusIconName =
	| "loader"
	| "hourglass"
	| "moon"
	| "circle-check"
	| "circle-stop"
	| "circle-x"
	| "circle-alert"
	| "circle-dot"
	| "circle-dashed"
	| "message-question"
	| "triangle-alert"
	| "hand";

export type Look = { tone: Tone; icon: StatusIconName; label: string };

export const TONE_CLASS: Record<Tone, { text: string; badge: string }> = {
	running: {
		text: "text-status-running",
		badge: "border-status-running/40 bg-status-running/10",
	},
	waiting: {
		text: "text-status-waiting",
		badge: "border-status-waiting/40 bg-status-waiting/10",
	},
	sleeping: {
		text: "text-status-sleeping",
		badge: "border-status-sleeping/40 bg-status-sleeping/10",
	},
	finished: {
		text: "text-status-finished",
		badge: "border-status-finished/40 bg-status-finished/10",
	},
	stopped: {
		text: "text-status-stopped",
		badge: "border-status-stopped/40 bg-status-stopped/10",
	},
	failed: {
		text: "text-status-failed",
		badge: "border-status-failed/40 bg-status-failed/10",
	},
	interrupted: {
		text: "text-status-interrupted",
		badge: "border-status-interrupted/40 bg-status-interrupted/10",
	},
	pass: {
		text: "text-outcome-pass",
		badge: "border-outcome-pass/40 bg-outcome-pass/10",
	},
	fail: {
		text: "text-outcome-fail",
		badge: "border-outcome-fail/40 bg-outcome-fail/10",
	},
	"needs-input": {
		text: "text-outcome-needs-input",
		badge: "border-outcome-needs-input/40 bg-outcome-needs-input/10",
	},
	label: {
		text: "text-outcome-label",
		badge: "border-outcome-label/40 bg-outcome-label/10",
	},
	neutral: { text: "text-muted-foreground", badge: "border-border" },
};

const RUN_LOOK: Record<StatusKey, Omit<Look, "label">> = {
	running: { tone: "running", icon: "loader" },
	waiting: { tone: "waiting", icon: "hourglass" },
	sleeping: { tone: "sleeping", icon: "moon" },
	finished: { tone: "finished", icon: "circle-check" },
	"nothing-to-do": { tone: "neutral", icon: "circle-dashed" },
	stopped: { tone: "stopped", icon: "circle-stop" },
	failed: { tone: "failed", icon: "circle-x" },
	interrupted: { tone: "interrupted", icon: "circle-alert" },
};

export function runStatusLook(
	status: RunStatus,
	result: RunResult | null = null,
): Look {
	const { key, word } = statusOf({ status, result });
	return { ...RUN_LOOK[key], label: word };
}

export const NEEDS_YOU: Look = {
	tone: "waiting",
	icon: "hand",
	label: "Needs you",
};

export function gateLook(gate: {
	canAnswer: boolean;
	answerPending: boolean;
}): Look {
	if (gate.answerPending) {
		return {
			tone: "neutral",
			icon: "circle-check",
			label: "Answer on its way",
		};
	}
	if (!gate.canAnswer) {
		return { tone: "neutral", icon: "hand", label: "Waits for another person" };
	}
	return NEEDS_YOU;
}

const OUTCOME: Record<string, Omit<Look, "label">> = {
	pass: { tone: "pass", icon: "circle-check" },
	fail: { tone: "fail", icon: "circle-x" },
	"needs-input": { tone: "needs-input", icon: "message-question" },
	error: { tone: "failed", icon: "triangle-alert" },
	interrupted: { tone: "interrupted", icon: "circle-alert" },
	stopped: { tone: "stopped", icon: "circle-stop" },
};

export function outcomeLook(outcome: string): Look {
	const look = (Object.hasOwn(OUTCOME, outcome)
		? OUTCOME[outcome]
		: undefined) ?? {
		tone: "label",
		icon: "circle-dot",
	};
	return { ...look, label: stepOutcomeLabel(outcome) };
}

export function stepLook(
	step: { state: StepState; outcome: string | null; nodeType?: string },
	runStatus?: RunStatus,
): Look {
	switch (step.state) {
		case "running":
			return runStatus === "sleeping" && step.nodeType !== "call"
				? runStatusLook("sleeping")
				: runStatusLook("running");
		case "waiting":
			return { tone: "waiting", icon: "hand", label: "Waiting for you" };
		case "failed":
			return runStatusLook("failed");
		case "stopped":
			return step.outcome === "interrupted"
				? runStatusLook("interrupted")
				: runStatusLook("stopped");
		case "done":
			return step.outcome
				? outcomeLook(step.outcome)
				: { tone: "finished", icon: "circle-check", label: "Done" };
	}
}

export type StepKindIconName =
	| "bot"
	| "terminal"
	| "split"
	| "hand"
	| "function"
	| "variable"
	| "hourglass"
	| "plug"
	| "flag"
	| "merge"
	| "lock"
	| "server"
	| "diff"
	| "convert"
	| "globe";

export type StepKind = { label: string; icon: StepKindIconName };

const NODE_ICON: Record<StepSummary["nodeType"], StepKindIconName> = {
	agent: "bot",
	command: "terminal",
	decision: "split",
	call: "function",
	value: "variable",
	wait: "hourglass",
	tool: "plug",
	end: "flag",
	join: "merge",
	lease: "lock",
	service: "server",
	"since-last-run": "diff",
	convert: "convert",
	"web-request": "globe",
};

export function stepKind(
	step: Pick<StepSummary, "nodeType" | "gate">,
): StepKind {
	if (step.nodeType === "decision" && step.gate !== null) {
		return { label: DECISION_LABEL.person, icon: "hand" };
	}
	return {
		label: NODE_TYPE_LABEL[step.nodeType],
		icon: NODE_ICON[step.nodeType],
	};
}
