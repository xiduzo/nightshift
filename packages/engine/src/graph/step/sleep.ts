import { Command, type LangGraphRunnableConfig } from "@langchain/langgraph";
import type { FlowNode, WaitUntil } from "@nightshift/flows";

import type { LeaseWait, PolicyWaitReason, RunEndReason } from "../../log";
import { type NodeAction, type StepContext, stopAtOf } from "../context";
import { planWait, type WaitStreak } from "../policy";
import { commitVisit, heldStep, takenUp } from "../position";
import { interruptNode, waitNodeId } from "../route";
import type {
	Pending,
	PendingParked,
	PendingWait,
	RunStateValues,
} from "../state";
import type { OpenStep } from "./step-handle";

export type WaitRequest = {
	reason: PolicyWaitReason;
	message: string;
	resetAt: number | null;
	harnessSessionId: string | null;
};

export type OwnWait = {
	reason: WaitUntil["kind"] | "lease";
	until: number | null;
	deadline: number | null;
	message: string;
	signal?: string;
	signalKey?: string;
	signalRules?: { outcome: string; when: string }[];
	lease?: LeaseWait;
};

export type DeviceWait = {
	reason: "device-offline";
	deviceId: string;
	name: string;
	changed(): Promise<boolean>;
};

export type SleepRequest =
	| ({ kind: "policy" } & WaitRequest)
	| ({ kind: "own" } & OwnWait)
	| ({
			kind: "device";
			grace?: true;
	  } & DeviceWait);

export type SleepOutcome =
	| { kind: "asleep"; command: Command }
	| { kind: "give-up"; error: string; endReason?: RunEndReason }
	| { kind: "stop-time"; reason: string; endReason: RunEndReason };

function stopTimeWait(request: WaitRequest): {
	reason: string;
	endReason: RunEndReason;
} {
	return request.reason === "usage-limit"
		? {
				reason: `Usage limit: ${request.message}. It resets after the stop time, so the run stopped. Resume the run to continue.`,
				endReason: "agent.usage_limit",
			}
		: {
				reason: `The network is down: ${request.message}. The next try is after the stop time, so the run stopped. Resume the run to continue.`,
				endReason: "agent.network",
			};
}

export function pendingWaitOf(
	pending: Pending | null | undefined,
): PendingWait | null {
	return pending?.kind === "wait" ? pending : null;
}

function streakOf(
	state: RunStateValues,
	node: FlowNode,
	step: OpenStep,
	reason: PendingWait["reason"],
): WaitStreak | null {
	const previous = pendingWaitOf(heldStep(state, node.id));
	return step.opened === "continue" &&
		previous?.stepId === step.stepId &&
		previous.reason === reason
		? previous.streak
		: null;
}

function cutToDeadline(
	until: number | null,
	deadline: number | null,
): number | null {
	if (deadline === null) return until;
	return until === null ? deadline : Math.min(until, deadline);
}

export async function sleep(
	ctx: StepContext,
	node: FlowNode,
	state: RunStateValues,
	config: LangGraphRunnableConfig,
	step: OpenStep,
	request: SleepRequest,
): Promise<SleepOutcome> {
	const runId = ctx.run.id;
	const now = ctx.now();
	const streak = streakOf(state, node, step, request.reason);
	const since = streak?.since ?? now;
	let until: number | null;
	let message: string;
	if (request.kind === "policy") {
		const plan = planWait({
			reason: request.reason,
			streak,
			message: request.message,
			resetAt: request.resetAt,
			policy: ctx.policy(),
			now,
			minuteMs: ctx.minuteMs,
		});
		if (plan.kind === "give-up") {
			return { kind: "give-up", error: plan.error, endReason: plan.endReason };
		}
		const stopAt = stopAtOf(state, config);
		if (stopAt !== null && plan.until >= stopAt) {
			return { kind: "stop-time", ...stopTimeWait(request) };
		}
		until = plan.until;
		message = plan.message;
	} else if (request.kind === "device") {
		const grace = request.grace ? ctx.policy().networkGraceMinutes : null;
		const giveUpAt = grace === null ? null : since + grace * ctx.minuteMs;
		if (giveUpAt !== null && now >= giveUpAt) {
			return {
				kind: "give-up",
				error: `${request.name} was offline for more than ${grace} min.`,
			};
		}
		const limit = Math.min(
			giveUpAt ?? Number.POSITIVE_INFINITY,
			stopAtOf(state, config) ?? Number.POSITIVE_INFINITY,
		);
		until = Number.isFinite(limit) ? limit : null;
		ctx.deviceLooks.set(step.stepId, request.changed);
		message = `${request.name} is offline. The step starts when it is back.`;
	} else {
		until = cutToDeadline(request.until, request.deadline);
		message = request.message;
	}
	const signal =
		request.kind === "own" && request.signal !== undefined
			? { signal: request.signal }
			: {};
	const signalKey =
		request.kind === "own" && request.signalKey !== undefined
			? { signalKey: request.signalKey }
			: {};
	const lease =
		request.kind === "own" && request.lease !== undefined
			? { lease: request.lease }
			: {};
	const signalRules =
		request.kind === "own" &&
		request.signalRules !== undefined &&
		request.signalRules.length > 0
			? { signalRules: request.signalRules }
			: {};
	const deviceId =
		request.kind === "device"
			? { deviceId: request.deviceId, deviceName: request.name }
			: request.kind === "policy"
				? { deviceId: step.device.id }
				: {};
	await ctx.log.append({
		type: "WaitStarted",
		runId,
		stepId: step.stepId,
		payload: {
			reason: request.reason,
			until,
			message,
			since,
			...signal,
			...signalKey,
			...signalRules,
			...deviceId,
			...lease,
		},
	});
	step.record(null, {
		type: "wait",
		reason: request.reason,
		until,
		message,
		...signal,
	});
	ctx.bus.publish(runId, { kind: "step-changed", stepId: step.stepId });
	step.leaveOpen();
	const pending: PendingWait = {
		kind: "wait",
		stepId: step.stepId,
		nodeId: node.id,
		visit: step.visit,
		reason: request.reason,
		until,
		message,
		streak: { count: (streak?.count ?? 0) + 1, since },
		session:
			request.kind === "policy"
				? {
						harnessSessionId: request.harnessSessionId,
					}
				: null,
	};
	return {
		kind: "asleep",
		command: new Command({
			update: { pending, ...commitVisit(node, step.visit) },
			goto: waitNodeId(node.id),
		}),
	};
}

export function waitNode(
	nodeId: string,
	ctx: Pick<StepContext, "log" | "run" | "bus" | "flow" | "kindOf">,
): NodeAction {
	const letGo = async (pending: PendingWait): Promise<Command> => {
		const run = await ctx.log.state(ctx.run.id);
		if (run.steps.get(pending.stepId)?.endedAt === null) {
			return new Command({ update: { pending }, goto: nodeId });
		}
		return stopped(pending);
	};
	const stopped = async (pending: PendingWait): Promise<Command> => {
		const parked: PendingParked = {
			kind: "parked",
			stepId: pending.stepId,
			nodeId,
			visit: pending.visit,
			harnessSessionId: pending.session?.harnessSessionId ?? null,
			status: "stopped",
			reason: null,
			endReason: "stopped_by_person",
		};
		const run = await ctx.log.state(ctx.run.id);
		return new Command({
			update: { pending: takenUp(run, parked) },
			goto: nodeId,
		});
	};
	return interruptNode({
		kind: "wait",
		nodeId,
		missing: `Nothing waits at node "${nodeId}".`,
		value: (pending) => ({
			kind: "wait",
			stepId: pending.stepId,
			nodeId,
			reason: pending.reason,
			until: pending.until,
			message: pending.message,
		}),
		answer(pending, answer) {
			if (answer?.kind === "resume") return stopped(pending);
			if (answer?.kind === "signal") {
				return new Command({
					update: {
						pending: {
							...pending,
							signal: answer.name,
							...(answer.data !== undefined ? { signalData: answer.data } : {}),
						},
					},
					goto: nodeId,
				});
			}
			return new Command({ update: { pending }, goto: nodeId });
		},
		stale: {
			ctx,
			letGo,
		},
	});
}
