import {
	Command,
	END,
	type LangGraphRunnableConfig,
} from "@langchain/langgraph";
import {
	endsFlow,
	type FlowEdge,
	type FlowNode,
	type JsonValue,
	nextEdge,
} from "@nightshift/flows";
import { messageOf } from "@nightshift/refusal";
import type { Device } from "../../device";
import {
	guardEndReason,
	leavingHolds,
	type RunEndReason,
	type StepGuard,
	type StepOutcome,
	type StepOutputs,
} from "../../log";
import { arrive, openRound, outrun, placeOf, reopenRound } from "../branches";
import type { NodeAction, StepContext, StopService } from "../context";
import { commitVisit, type DoneStep, takenUp } from "../position";
import type { PendingParked, RunStateUpdate, RunStateValues } from "../state";
import { interruptNode } from "./interrupt";
import { scopeOf } from "./scope";

export const parkNodeId = (nodeId: string) => `park__${nodeId}`;
export const waitNodeId = (nodeId: string) => `wait__${nodeId}`;
export const askNodeId = (nodeId: string) => `ask__${nodeId}`;

export const isInterruptNode = (name: string) =>
	name.startsWith("park__") ||
	name.startsWith("wait__") ||
	name.startsWith("ask__");

export type StepEnd = {
	stepId: string;
	visit: number;
	outcome: StepOutcome;
	outputs: StepOutputs;
	error: string | null;
	guard?: StepGuard;
	endReason?: RunEndReason;
	harnessSessionId?: string | null;
	variables?: Record<string, JsonValue>;
};

export function parkCommand(input: {
	node: FlowNode;
	status: "failed" | "stopped";
	reason: string | null;
	endReason: RunEndReason;
	step: StepEnd | null;
	update?: RunStateUpdate;
	atStopTime?: boolean;
}): Command {
	const { node, step } = input;
	const pending: PendingParked = {
		kind: "parked",
		stepId: step?.stepId ?? null,
		nodeId: node.id,
		visit: step?.visit ?? 0,
		harnessSessionId: step?.harnessSessionId ?? null,
		status: input.status,
		reason: input.reason,
		endReason: input.endReason,
		...(input.atStopTime ? { atStopTime: true } : {}),
	};
	return new Command({
		update: { ...input.update, pending },
		goto: parkNodeId(node.id),
	});
}

export function parkStopped(
	node: FlowNode,
	end: StepEnd,
	why: { reason: string; endReason: RunEndReason },
	update?: RunStateUpdate,
): Command {
	return parkCommand({
		node,
		status: "stopped",
		...why,
		step: end,
		atStopTime: true,
		update: {
			...update,
			nodes: { [node.id]: end.outputs },
			...commitVisit(node, end.visit),
		},
	});
}

export function parkFailed(
	node: FlowNode,
	end: StepEnd & { guard: StepGuard },
	reason: string,
	update?: RunStateUpdate,
): Command {
	return parkCommand({
		node,
		status: "failed",
		reason,
		endReason: guardEndReason(end.guard),
		step: end,
		update: {
			...update,
			nodes: { [node.id]: end.outputs },
			...commitVisit(node, end.visit),
		},
	});
}

export function route(
	ctx: StepContext,
	state: RunStateValues,
	node: FlowNode,
	end: StepEnd,
	config: LangGraphRunnableConfig,
	extra?: RunStateUpdate,
): Promise<Command> {
	return routeOn(ctx, state, node, end, config, extra, null);
}

export function routeDone(
	ctx: StepContext,
	state: RunStateValues,
	node: FlowNode,
	done: DoneStep,
	config: LangGraphRunnableConfig,
	extra?: RunStateUpdate,
): Promise<Command> {
	const { ended } = done;
	const end: StepEnd = {
		stepId: done.step.id,
		visit: done.step.visit,
		outcome: ended.outcome,
		outputs: ended.outputs,
		error: ended.error,
		...(ended.guard ? { guard: ended.guard } : {}),
		...(ended.endReason ? { endReason: ended.endReason } : {}),
		...(ended.variables ? { variables: ended.variables } : {}),
	};
	return routeOn(ctx, state, node, end, config, extra, done.edges);
}

async function routeOn(
	ctx: StepContext,
	state: RunStateValues,
	node: FlowNode,
	end: StepEnd,
	config: LangGraphRunnableConfig,
	extra: RunStateUpdate | undefined,
	taken: DoneStep["edges"] | null,
): Promise<Command> {
	const { outcome, visit } = end;
	const update: RunStateUpdate = {
		...extra,
		nodes: { [node.id]: end.outputs },
		...(end.variables ? { vars: end.variables } : {}),
		...commitVisit(node, visit),
		pending: { [node.id]: null },
	};
	const kept = { ...update };
	const park = (status: "failed" | "stopped", reason: string | null) =>
		parkCommand({
			node,
			status,
			reason,
			endReason: parkedFor(end, status),
			step: end,
			update: kept,
		});
	if (state.cascades?.[node.id]) {
		update.cascades = { [node.id]: null };
	}
	const run = await ctx.log.state(ctx.run.id);
	if (outrun(ctx.flow, run, node.id, scopeOf(config))) {
		return new Command({ update });
	}
	if (outcome === "stopped" && !extra?.wrappingUp) {
		return park("stopped", null);
	}
	if (outcome === "error" || outcome === "interrupted") {
		return park(
			"failed",
			`Node "${node.id}" failed: ${end.error ?? "unknown error"}`,
		);
	}
	const choice = nextEdge({
		flow: ctx.flow,
		from: node.id,
		outcome,
		traversals: state.traversals,
	});
	const [first] = taken ?? [];
	if (first && choice.kind !== "fan-out") {
		await leaveScopes(ctx, end, [{ from: node.id, to: first.to }], config);
		return new Command({
			update: {
				...update,
				...arrivalAt(ctx, state, node, first.to, config),
				traversals: {
					[first.edgeId]: (state.traversals[first.edgeId] ?? 0) + 1,
				},
			},
			goto: first.to,
		});
	}
	if (choice.kind === "end") {
		const kind = ctx.kindOf(node);
		if (placeOf(ctx.flow, node.id)) {
			return park(
				"failed",
				`Node "${node.id}" ended with "${outcome}" on a branch, and no edge leads on to its Join.`,
			);
		}
		if (endsFlow(node, outcome)) {
			await leaveScopes(ctx, end, [], config);
			const result = kind.endResult(node, outcome);
			const report = kind.endReport(node, end.outputs);
			return new Command({
				update: {
					...update,
					ended: {
						status: "finished",
						nodeId: node.id,
						outcome,
						reason: kind.endSentence(node, outcome, end.outputs),
						...(result !== null ? { result } : {}),
						...(report !== null ? { report } : {}),
					},
				},
				goto: END,
			});
		}
		return park(
			"failed",
			`Node "${node.id}" ended with "${outcome}" and no edge leaves it on that outcome.`,
		);
	}
	if (choice.kind === "exhausted") {
		const edges = choice.edges
			.map(
				(e) =>
					`"${e.id}" (${e.from} → ${e.to} on ${e.outcome}, max ${e.max ?? "∞"})`,
			)
			.join(", ");
		return park(
			"failed",
			`Node "${node.id}" ended with "${outcome}", but edge ${edges} reached its max.`,
		);
	}
	if (choice.kind === "fan-out") {
		const logged = new Set((taken ?? []).map((e) => e.edgeId));
		const traversals: Record<string, number> = {};
		for (const edge of choice.edges) {
			traversals[edge.id] = (state.traversals[edge.id] ?? 0) + 1;
			if (logged.has(edge.id)) continue;
			await takeEdge(ctx, edge, outcome, config);
		}
		await leaveScopes(ctx, end, choice.edges, config);
		return new Command({
			update: {
				...update,
				...openRound(ctx, state, node.id, outcome),
				traversals,
			},
			goto: choice.edges.map((edge) => edge.to),
		});
	}
	const { edge } = choice;
	await takeEdge(ctx, edge, outcome, config);
	await leaveScopes(ctx, end, [edge], config);
	return new Command({
		update: {
			...update,
			...arrivalAt(ctx, state, node, edge.to, config),
			traversals: { [edge.id]: (state.traversals[edge.id] ?? 0) + 1 },
		},
		goto: edge.to,
	});
}

function parkedFor(end: StepEnd, status: "failed" | "stopped"): RunEndReason {
	if (end.guard) return guardEndReason(end.guard);
	if (end.endReason) return end.endReason;
	return status === "stopped" ? "stopped_by_person" : "_OTHER";
}

async function takeEdge(
	ctx: StepContext,
	edge: FlowEdge,
	outcome: string,
	config: LangGraphRunnableConfig,
): Promise<void> {
	await ctx.log.append({
		type: "EdgeTaken",
		runId: ctx.run.id,
		payload: {
			edgeId: edge.id,
			from: edge.from,
			to: edge.to,
			outcome,
			scope: scopeOf(config),
		},
	});
}

async function leaveScopes(
	ctx: StepContext,
	end: StepEnd,
	edges: readonly { from: string; to: string }[],
	config: LangGraphRunnableConfig,
): Promise<void> {
	const { holds } = await ctx.log.state(ctx.run.id);
	if (holds.length === 0) return;
	const left = leavingHolds(holds, {
		stepId: end.stepId,
		scope: scopeOf(config),
		edges,
	});
	if (left.length === 0) return;
	const leases: string[] = [];
	const services: StopService[] = [];
	for (const hold of left) {
		switch (hold.kind) {
			case "lease":
				await ctx.log.append({
					type: "LeaseReleased",
					runId: ctx.run.id,
					payload: { name: hold.name, why: "scope" },
				});
				leases.push(hold.name);
				break;
			case "service":
				await ctx.log.append({
					type: "ServiceStopped",
					runId: ctx.run.id,
					payload: { nodeId: hold.nodeId, scope: hold.scope, why: "scope" },
				});
				services.push({ service: hold, device: deviceOfService(ctx, hold) });
				break;
		}
	}
	if (services.length > 0) await ctx.services.stop(ctx.run.id, services);
	if (leases.length === 0) return;
	try {
		await ctx.leases.release(ctx.run.id, leases);
	} catch (error) {
		console.warn(
			`[engine] run ${ctx.run.id} could not let go of a lease: ${messageOf(error)}`,
		);
	}
}

function deviceOfService(
	ctx: StepContext,
	hold: { deviceId: string },
): Device | null {
	try {
		return ctx.placement.deviceById(hold.deviceId, ctx.run);
	} catch {
		return null;
	}
}

function arrivalAt(
	ctx: StepContext,
	state: RunStateValues,
	node: FlowNode,
	to: string,
	config: LangGraphRunnableConfig,
): RunStateUpdate {
	const target = ctx.flow.nodes.find((n) => n.id === to);
	if (target?.type !== "join") return {};
	return arrive(ctx, state, node.id, target, ctx.now(), config);
}

export function parkNode(
	node: FlowNode,
	ctx: Pick<StepContext, "log" | "run" | "flow">,
): NodeAction {
	return interruptNode({
		kind: "parked",
		nodeId: node.id,
		missing: `Nothing waits at node "${node.id}".`,
		value: (pending) => ({
			kind: "parked",
			stepId: pending.stepId,
			nodeId: node.id,
			status: pending.status,
			reason: pending.reason,
			...(pending.endReason !== undefined
				? { endReason: pending.endReason }
				: {}),
			...(pending.atStopTime ? { atStopTime: true } : {}),
		}),
		answer: async (pending, _answer, state) => {
			const run = await ctx.log.state(ctx.run.id);
			return new Command({
				update: {
					pending: takenUp(run, pending),
					...reopenRound(ctx.flow, state, node.id),
				},
				goto: node.id,
			});
		},
	});
}
