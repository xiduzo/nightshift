import type { FlowNode } from "@nightshift/flows";
import type { DerivedStep, RunState, Scope } from "../../log";
import { DEFAULT_RESUME_PROMPT, type ResumeRules } from "../context";

import { type DoneStep, isCutShort, positionOf } from "../position";
import type { PositionState } from "../state";
import { resumePrompt } from "./resume-prompt";
import { pendingWaitOf } from "./sleep";
import type { StepStart } from "./step-handle";

export type ResumePoint =
	| { kind: "new" }
	| ({ kind: "done" } & DoneStep)
	| {
			kind: "continue";
			step: DerivedStep;
			harnessSessionId: string | null;
			prompt: string | null;
	  }
	| {
			kind: "reopen";
			step: DerivedStep;
			harnessSessionId: string | null;
			prompt: string | null;
	  };

export const RESUME_RULES = {
	agent: { parked: "with-session", crashed: "with-session" },
	model: { parked: "new", crashed: "new" },
	call: { parked: "new", crashed: "take-up" },
	callEach: { parked: "cut-short", crashed: "take-up", loop: true },
	gate: { parked: "new", crashed: "asked-gate" },
	wait: { parked: "new", crashed: "new" },
	fresh: { parked: "new", crashed: "new" },
} as const satisfies Record<string, ResumeRules>;

export function resumePoint(
	node: Pick<FlowNode, "id">,
	state: PositionState,
	runState: RunState,
	scope: Scope | null,
	rules: ResumeRules,
): ResumePoint {
	const at = positionOf(state, runState, scope);
	const done = at.done(node);
	if (done) return { kind: "done", ...done };
	const held = at.held(node);

	const sleeping = pendingWaitOf(held?.pending);
	if (held && sleeping) {
		const own = held.step;
		if (!own) return { kind: "new" };
		const session = sleeping.session?.harnessSessionId ?? sessionOf(own);
		return takeUp(runState, own, session);
	}

	if (held?.pending.kind === "gate" && held.pending.answer !== undefined) {
		const own = held.step;
		if (!own) return { kind: "new" };
		return reopen(
			runState,
			own,
			sessionOf(own),
			own.gate ? held.pending.answer : undefined,
		);
	}

	if (held?.pending.kind === "parked") {
		const { pending, step: own } = held;
		if (!own) return { kind: "new" };
		const session = pending.harnessSessionId ?? sessionOf(own);
		switch (rules.parked) {
			case "new":
				return { kind: "new" };
			case "with-session":
				return session ? reopen(runState, own, session) : { kind: "new" };
			case "cut-short":
				return isCutShort(own)
					? takeUp(runState, own, session)
					: { kind: "new" };
		}
	}

	if (rules.loop && at.looping(node)) {
		const latest = at.latest(node);
		if (latest) return takeUp(runState, latest, sessionOf(latest));
	}

	const crashed = at.uncommitted(node);
	if (!crashed) return { kind: "new" };
	switch (rules.crashed) {
		case "new":
			return { kind: "new" };
		case "take-up":
			return takeUp(runState, crashed, sessionOf(crashed));
		case "with-session": {
			const session = sessionOf(crashed);
			return session ? reopen(runState, crashed, session) : { kind: "new" };
		}
		case "asked-gate":
			return gateAsked(crashed)
				? {
						kind: "continue",
						step: crashed,
						harnessSessionId: null,
						prompt: null,
					}
				: { kind: "new" };
	}
}

export type StepEntry = Exclude<ResumePoint, { kind: "done" }>;

export function entryOf(point: StepEntry): StepStart {
	switch (point.kind) {
		case "new":
			return { kind: "new" };
		case "continue":
			return { kind: "continue", stepId: point.step.id };
		case "reopen":
			return { kind: "reopen", stepId: point.step.id, prompt: point.prompt };
	}
}

function takeUp(
	runState: RunState,
	step: DerivedStep,
	session: string | null,
): ResumePoint {
	if (step.endedAt !== null) return reopen(runState, step, session);
	return {
		kind: "continue",
		step,
		harnessSessionId: session,
		prompt: session ? resumePrompt(runState, step) : null,
	};
}

function reopen(
	runState: RunState,
	step: DerivedStep,
	session: string | null,
	answer?: string,
): ResumePoint {
	return {
		kind: "reopen",
		step,
		harnessSessionId: session,
		prompt: session ? resumePrompt(runState, step, answer) : null,
	};
}

export function gateAsked(step: DerivedStep): boolean {
	return (
		step.endedAt === null &&
		step.gate !== null &&
		step.gate.openedSeq > step.openedSeq
	);
}

export function sessionOf(step: DerivedStep | undefined): string | null {
	return (
		step?.sessions.findLast((s) => s.harnessSessionId)?.harnessSessionId ?? null
	);
}

export function rerunEntryOf(
	node: Pick<FlowNode, "id">,
	runState: RunState,
	scope: Scope | null,
): { harnessSessionId: string; prompt: string } | null | undefined {
	if (scope) return undefined;
	const resumed = runState.resumes.at(-1);
	if (resumed?.payload.action !== "rerun") return undefined;
	if (resumed.payload.nodeId !== node.id) return undefined;
	const after = resumed.seq;
	for (const step of runState.steps.values()) {
		if (step.openings.some((opening) => opening.seq > after)) return undefined;
	}
	const { stepId: from, prompt } = resumed.payload;
	if (from === null) return null;
	const session = sessionOf(runState.steps.get(from));
	return session
		? { harnessSessionId: session, prompt: prompt ?? DEFAULT_RESUME_PROMPT }
		: null;
}
