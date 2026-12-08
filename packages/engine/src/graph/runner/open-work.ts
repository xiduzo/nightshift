import type { Flow, FlowNode } from "@nightshift/flows";
import {
	type DerivedSession,
	type DerivedStep,
	type EnginePayloads,
	guardEndReason,
	type RunBus,
	type RunEndReason,
	type RunLog,
	type RunRow,
	type RunState,
	type StepOutputs,
} from "../../log";
import {
	ANSWER_DROPPED,
	deriveSteps,
	isOpenStatus,
	parkedSteps,
	withEnclosing,
} from "../../read";
import type { CutShortOutcome, NodeKind } from "../context";
import { NODE_KINDS } from "../nodes";
import type { Overdue } from "./deadlines";
import { letGo, type RunHolds } from "./holds";

export type CutShort =
	| { kind: "stopped" }
	| ({ kind: "overdue" } & Overdue)
	| { kind: "interrupted"; reason: string; waits?: boolean };

export type OpenWork = {
	sessions: DerivedSession[];
	steps: DerivedStep[];
	endsRun: boolean;
};

export function openWork(
	runState: RunState,
	cut: Pick<CutShort, "kind"> & { waits?: boolean },
): OpenWork {
	const keepsWaits = cut.kind === "interrupted" && !cut.waits;
	const parked = new Set(
		keepsWaits ? parkedSteps(runState).map((s) => s.id) : [],
	);
	const { status } = runState;
	return {
		sessions: [...runState.sessions.values()].filter((s) => s.ending === null),
		steps: deriveSteps(runState)
			.filter((s) => s.endedAt === null && !parked.has(s.id))
			.sort((a, b) => b.startSeq - a.startSeq),
		endsRun: keepsWaits ? status === "running" : isOpenStatus(status),
	};
}

export type ClosingEvent =
	| {
			type: "SessionEnded";
			stepId: string | null;
			sessionId: string;
			payload: EnginePayloads["SessionEnded"];
	  }
	| {
			type: "StepEnded";
			stepId: string;
			payload: EnginePayloads["StepEnded"];
	  }
	| {
			type: "RunWarned";
			stepId: string;
			payload: EnginePayloads["RunWarned"];
	  }
	| { type: "RunEnded"; payload: EnginePayloads["RunEnded"] };

export type RunFlows = { flow: Flow; called: Record<string, Flow> };

const CUTS = {
	stopped: {
		session: {
			outcome: "stopped",
			error: "The step was stopped.",
			errorKind: "aborted",
		},
		step: "stopped",
		run: "stopped",
	},
	overdue: {
		session: {
			outcome: "failed",
			error: "The step was stopped.",
			errorKind: "aborted",
		},
		step: "error",
		run: "failed",
	},
	interrupted: {
		session: {
			outcome: "interrupted",
			error: "Night Shift stopped while this ran.",
			errorKind: null,
		},
		step: "interrupted",
		run: "interrupted",
	},
} as const satisfies Record<
	CutShort["kind"],
	{
		session: Pick<
			EnginePayloads["SessionEnded"],
			"outcome" | "error" | "errorKind"
		>;
		step: CutShortOutcome;
		run: EnginePayloads["RunEnded"]["status"];
	}
>;

export function closingEvents(
	runState: RunState,
	cut: CutShort,
	flows: RunFlows | null,
): ClosingEvent[] {
	const open = openWork(runState, cut);
	const rule = CUTS[cut.kind];
	const reason =
		cut.kind === "overdue"
			? `Node "${cut.nodeId}" failed: ${cut.error}`
			: cut.kind === "interrupted"
				? cut.reason
				: null;
	const stepError = (step: DerivedStep): string | null => {
		if (cut.kind === "overdue") {
			return step.id === cut.stepId ? cut.error : reason;
		}
		return cut.kind === "interrupted" ? rule.session.error : null;
	};
	const closing: ClosingEvent[] = open.sessions.map((session) => ({
		type: "SessionEnded",
		stepId: session.stepId,
		sessionId: session.id,
		payload: {
			...rule.session,
			usage: session.spent?.usage ?? null,
			costUsd: session.spent?.costUsd ?? null,
			...(session.spent?.costSource !== undefined
				? { costSource: session.spent.costSource }
				: {}),
			resetAt: null,
		},
	}));
	for (const step of open.steps) {
		const node = flows
			? nodesOf(flows, withEnclosing(runState, step.id)).get(step.id)
			: undefined;
		closing.push({
			type: "StepEnded",
			stepId: step.id,
			payload: {
				outcome: rule.step,
				outputs: cutShortOutputsOf(step, node, rule.step),
				error: stepError(step),
			},
		});
		if (
			cut.kind === "overdue" &&
			cut.reason === "idle" &&
			step.id === cut.stepId
		) {
			closing.push({
				type: "RunWarned",
				stepId: step.id,
				payload: { kind: "stalled", message: cut.error },
			});
		}
		if (step.gate?.queued) {
			const stopped =
				cut.kind === "interrupted" ? "Night Shift stopped" : "The run stopped";
			closing.push({
				type: "RunWarned",
				stepId: step.id,
				payload: {
					kind: "answer-dropped",
					message: `${ANSWER_DROPPED} ${stopped} before the Gate took it.`,
				},
			});
		}
	}
	if (open.endsRun) {
		closing.push({
			type: "RunEnded",
			payload: {
				status: rule.run,
				reason,
				endReason: cutEndReason(cut),
				...(cut.kind === "overdue" ? { node: cut.nodeId } : {}),
			},
		});
	}
	return closing;
}

function cutEndReason(cut: CutShort): RunEndReason {
	if (cut.kind === "stopped") return "stopped_by_person";
	if (cut.kind === "overdue" && cut.reason === "idle") {
		return guardEndReason("idle");
	}
	return "_OTHER";
}

export type CloseDeps = {
	log: RunLog;
	bus: RunBus;
	flowOf(row: RunRow): Flow;
	calledFlowsOf(row: RunRow): Record<string, Flow>;
	holds?: RunHolds;
};

export async function closeOpenWork(
	deps: CloseDeps,
	runId: string,
	cut: CutShort,
): Promise<void> {
	const runState = await deps.log.state(runId);
	const flows =
		openWork(runState, cut).steps.length > 0
			? await runFlowsOf(deps, runId)
			: null;
	const closing = closingEvents(runState, cut, flows);
	for (const event of closing) {
		await deps.log.append({ ...event, runId });
		if (event.type === "StepEnded") {
			deps.bus.publish(runId, { kind: "step-changed", stepId: event.stepId });
		}
		if (event.type === "RunEnded" && deps.holds) {
			await letGo(deps.holds, runId, event.payload.status);
		}
	}
	if (closing.length > 0) deps.bus.publish(runId, { kind: "status-changed" });
}

async function runFlowsOf(
	deps: CloseDeps,
	runId: string,
): Promise<RunFlows | null> {
	try {
		const row = await deps.log.row(runId);
		return { flow: deps.flowOf(row), called: deps.calledFlowsOf(row) };
	} catch (error) {
		console.warn(
			`[engine] the flow of run ${runId} cannot be read: its open steps end without their nodes`,
			error,
		);
		return null;
	}
}

function cutShortOutputsOf(
	step: DerivedStep,
	node: FlowNode | undefined,
	outcome: CutShortOutcome,
): StepOutputs {
	const kind = NODE_KINDS[step.nodeType] as NodeKind;
	return kind.cutShortOutputs(step, node, outcome);
}

function nodesOf(
	flows: RunFlows,
	chain: readonly DerivedStep[],
): Map<string, FlowNode> {
	const nodes = new Map<string, FlowNode>();
	let current: Flow | undefined = flows.flow;
	for (const step of [...chain].reverse()) {
		const node: FlowNode | undefined = current?.nodes.find(
			(n) => n.id === step.nodeId,
		);
		if (!node) break;
		nodes.set(step.id, node);
		current = node.type === "call" ? flows.called[node.flow] : undefined;
	}
	return nodes;
}
