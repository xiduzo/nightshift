import type { Flow } from "@nightshift/flows";
import {
	type DerivedStep,
	type EnginePayloads,
	type ResumedBy,
	type RunState,
	runDueAt,
	type Scope,
} from "../../log";

import {
	deriveInputs,
	deriveNodeOutputs,
	deriveTraversals,
	deriveVariables,
	waitingSession,
} from "../../read";
import {
	RunRefusal,
	type RunResult,
	type RunStatus,
	refuseUnless,
} from "../../run-status";
import { placeOf, reopenRound, unreachableJoin } from "../branches";
import { DEFAULT_RESUME_PROMPT } from "../context";
import {
	latestFront,
	loggedVisits,
	positionOf,
	reenteredNode,
	takeBackVisit,
} from "../position";
import type { Parked, ResumeValue, RunStateUpdate } from "../state";
import { sessionOf } from "../step";
import {
	resumeEach,
	type ThreadEntry,
	type ThreadSnapshot,
	type ThreadState,
} from "./thread";

export function reentryUpdate(
	flow: Flow,
	run: RunState,
	reentered: string | null = reenteredNode(run),
): RunStateUpdate {
	return {
		inputs: deriveInputs(run),
		stopAt: run.stopAt,
		dueAt: runDueAt(run.started?.payload.trigger),
		visits: loggedVisits(flow, run, reentered),
		nodes: deriveNodeOutputs(run, ""),
		vars: deriveVariables(run, ""),
		traversals: deriveTraversals(run, ""),
		ended: null,
		pending: null,
	};
}

export type ResumeTarget = {
	nodeId: string;
	stepId: string | null;
	scope: Scope | null;
	topNodeId: string;
};

function resumeTarget(run: RunState): ResumeTarget | null {
	const { last, movedOn } = latestFront(run);
	let nodeId: string;
	let scope: Scope | null;
	if (movedOn) {
		nodeId = movedOn.payload.to;
		scope = movedOn.payload.scope ?? null;
	} else if (last) {
		nodeId = last.nodeId;
		scope = last.scope;
	} else {
		return null;
	}
	const topNodeId = callersOf(run, scope).at(-1)?.nodeId ?? nodeId;
	return { nodeId, stepId: null, scope, topNodeId };
}

function targetOf(
	flow: Flow,
	run: RunState,
	thread: ThreadSnapshot,
): ResumeTarget | null {
	const step = waitingSession(run);
	if (step) {
		const topNodeId = callersOf(run, step.scope).at(-1)?.nodeId ?? step.nodeId;
		return {
			nodeId: step.nodeId,
			stepId: step.id,
			scope: step.scope,
			topNodeId,
		};
	}
	if (thread.state.kind === "interrupted") {
		const parked = thread.state.interrupts.find(
			({ value }) => value.kind === "parked" && placeOf(flow, value.nodeId),
		)?.value;
		if (parked) {
			const { nodeId } = parked;
			return { nodeId, stepId: null, scope: null, topNodeId: nodeId };
		}
	}
	return resumeTarget(run);
}

function callersOf(run: RunState, scope: Scope | null): DerivedStep[] {
	const callers: DerivedStep[] = [];
	for (let at = scope; at; ) {
		const caller = run.steps.get(at.parentStepId);
		if (!caller) break;
		callers.push(caller);
		at = caller.scope;
	}
	return callers;
}

export const DAEMON_RESUME_PROMPT =
	"Night Shift stopped while you worked on this, so your last actions may or may not have happened. Before you repeat any of them, check the worktree (git status, git log) and the remote (pushed branches, pull requests, comments). Then continue where you left off.";
export const DAEMON_RESUME_REASON = "Night Shift restarted.";

export type ReentryRequest =
	| { kind: "resume"; by: ResumedBy; prompt?: string; action?: "restart" }
	| {
			kind: "rerun";
			by: ResumedBy;
			nodeId: string;
			stepId?: string;
			prompt?: string;
			fresh?: boolean;
	  };

export type ReentryPlan = {
	resumed: EnginePayloads["RunResumed"];
	entry: ThreadEntry;
	clearTasks: boolean;
};

export function rerunNodeRefusal(flow: Flow, nodeId: string): string | null {
	return flow.nodes.some((n) => n.id === nodeId)
		? null
		: `This run's flow has no node "${nodeId}". Pick a step of the run's own flow, not one inside a called flow.`;
}

export const joinUnreachable = (joinId: string): string =>
	`The Join "${joinId}" waits for a branch that did not finish. Run again from a step before the branches. If that branch can still reach the Join, resume the run.`;

export function planReentry(input: {
	flow: Flow;
	run: RunState;
	thread: ThreadSnapshot;
	request: ReentryRequest;
	now: number;
}): ReentryPlan {
	const { flow, run, thread, request } = input;
	const stopAt = run.stopAt;
	const clearStopAt = stopAt !== null && input.now >= stopAt;
	const cleared: RunStateUpdate | undefined = clearStopAt
		? { stopAt: null }
		: undefined;
	if (request.kind === "rerun") {
		const refusal = rerunNodeRefusal(flow, request.nodeId);
		if (refusal) throw new RunRefusal("unknown-node", refusal);
	}
	refuseLive(request.kind, run.status, run.end?.result ?? null);
	if (request.kind === "rerun") {
		const joinId = thread.hasCheckpoint
			? unreachableJoin(flow, thread.values, request.nodeId, thread.endedTasks)
			: null;
		if (joinId)
			throw new RunRefusal("join-unreachable", joinUnreachable(joinId));
		return planRerun(flow, run, thread, request, clearStopAt, cleared);
	}
	const target = targetOf(flow, run, thread) ?? {
		nodeId: flow.start,
		stepId: null,
		scope: null,
		topNodeId: flow.start,
	};
	const prompt =
		request.prompt ??
		(request.by === "daemon" ? DAEMON_RESUME_PROMPT : DEFAULT_RESUME_PROMPT);
	const resumed: EnginePayloads["RunResumed"] = {
		nodeId: target.nodeId,
		stepId: target.stepId,
		prompt: target.stepId ? prompt : null,
		scope: target.scope,
		...(clearStopAt ? { clearStopAt: true } : {}),
		by: request.by,
		...(request.by === "daemon" ? { reason: DAEMON_RESUME_REASON } : {}),
		...(request.action ? { action: request.action } : {}),
	};
	const update = cleared ? { update: cleared } : {};
	const answer = (parked: Parked): ResumeValue =>
		parked.kind === "gate" ? { kind: "reopen" } : { kind: "resume" };
	const lost = request.by === "daemon" ? lostPark(run, thread.state) : null;
	if (lost) {
		const { clearStopAt: _, ...kept } = resumed;
		return {
			resumed: { ...kept, nodeId: lost.nodeId, stepId: null, prompt: null },
			entry: { kind: "continue" },
			clearTasks: false,
		};
	}
	switch (thread.state.kind) {
		case "interrupted": {
			const each = resumeEach(thread.state, answer);
			return {
				resumed,
				entry: {
					kind: "resume",
					value: answer(thread.state.value),
					...update,
					...(each ? { each } : {}),
				},
				clearTasks: false,
			};
		}
		case "pending":
			return {
				resumed,
				entry: { kind: "continue", ...update },
				clearTasks: false,
			};
		case "ended":
		case "fresh":
			return {
				resumed,
				entry: {
					kind: "goto",
					nodeId: target.topNodeId,
					update: {
						...reenteredSeed(flow, run, thread),
						...reopenRound(flow, thread.values, target.topNodeId),
						...cleared,
					},
				},
				clearTasks: false,
			};
	}
}

function lostPark(run: RunState, at: ThreadState): Parked | null {
	if (at.kind !== "interrupted") return null;
	const walk = run.walk?.seq ?? Number.POSITIVE_INFINITY;
	return (
		at.interrupts.find(({ value }) => {
			if (value.kind !== "parked" || value.stepId === null) return false;
			const end = run.steps.get(value.stepId)?.openings.at(-1)?.end;
			if (!end || end.seq < walk) return false;
			return run.ends.every(
				(e) => e.seq < end.seq || e.payload.status === "interrupted",
			);
		})?.value ?? null
	);
}

function reenteredSeed(
	flow: Flow,
	run: RunState,
	thread: ThreadSnapshot,
): RunStateUpdate {
	if (!thread.hasCheckpoint) return reentryUpdate(flow, run);
	return {
		ended: null,
		pending: null,
		...takeBackVisit(thread.values, reenteredNode(run)),
	};
}

function planRerun(
	flow: Flow,
	run: RunState,
	thread: ThreadSnapshot,
	request: Extract<ReentryRequest, { kind: "rerun" }>,
	clearStopAt: boolean,
	cleared: RunStateUpdate | undefined,
): ReentryPlan {
	const { nodeId } = request;
	const last =
		request.stepId === undefined
			? positionOf(thread.values, run, null).latest({ id: nodeId })
			: run.steps.get(request.stepId);
	if (
		request.stepId !== undefined &&
		(last?.nodeId !== nodeId || last.scope !== null)
	) {
		throw new RunRefusal(
			"unknown-step",
			`That step is not a step of "${nodeId}" in the run's own flow.`,
		);
	}
	const continued =
		!request.fresh && last?.nodeType === "agent" && sessionOf(last) !== null
			? last
			: null;
	const seed: RunStateUpdate = thread.hasCheckpoint
		? {
				ended: null,
				pending: null,
				visits: loggedVisits(flow, run, null),
				loops: Object.fromEntries(
					Object.keys(thread.values.loops ?? {}).map((id) => [id, null]),
				),
				...reopenRound(flow, thread.values, nodeId),
			}
		: reentryUpdate(flow, run, null);
	return {
		resumed: {
			nodeId,
			stepId: continued?.id ?? null,
			prompt: continued ? (request.prompt ?? DEFAULT_RESUME_PROMPT) : null,
			scope: null,
			...(clearStopAt ? { clearStopAt: true } : {}),
			by: request.by,
			action: "rerun",
		},
		entry: { kind: "goto", nodeId, update: { ...seed, ...cleared } },
		clearTasks: thread.hasCheckpoint && thread.hasTasks,
	};
}

function refuseLive(
	kind: ReentryRequest["kind"],
	status: RunStatus,
	result: RunResult | null,
): void {
	refuseUnless(kind, status, true, result);
	if (status === "sleeping") {
		throw new Error("A sleeping run wakes. It does not re-enter.");
	}
}
