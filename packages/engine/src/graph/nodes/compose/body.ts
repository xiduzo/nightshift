import {
	type GraphInterrupt,
	isGraphInterrupt,
	type LangGraphRunnableConfig,
} from "@langchain/langgraph";
import {
	type CallNode,
	type Flow,
	type FlowNode,
	type JsonValue,
	type NodeOutputs,
	type Outcome,
	placesItself,
} from "@nightshift/flows";
import {
	type InputValues,
	type RunEndReason,
	type Scope,
	type StepOutputs,
	scopeKey,
} from "../../../log";
import { deriveNodeOutputs, deriveVariables } from "../../../read";
import { isTestRun, type RunResult } from "../../../run-status";
import { compileFlow } from "../../compile";
import type { StepContext } from "../../context";
import {
	flowOutputs,
	flowOutputsVerdict,
	keepOutputTypes,
	outputTypes,
} from "../../data";

import type { Parked, RunStateValues } from "../../state";
import { CallCut, type OpenStep } from "../../step";

export type BodyRun = {
	branch: string;
	base_branch: string;
	index: string;
	due_at: string;
};

export type BodyEnd =
	| {
			kind: "finished";
			node: FlowNode;
			outcome: Outcome;
			result?: RunResult;
			reason: string | null;
			report?: string;
			nodes: NodeOutputs;
			vars: Record<string, JsonValue>;
	  }
	| { kind: "failed"; reason: string; endReason: RunEndReason }
	| {
			kind: "stopped";
			reason: string | null;
			atStopTime: boolean;
			interrupt: GraphInterrupt;
	  }
	| { kind: "aborted"; reason: string; interrupt: GraphInterrupt }
	| { kind: "cut" }
	| { kind: "paused"; interrupt: GraphInterrupt };

export type BodyGraph = ReturnType<ReturnType<typeof compileFlow>["compile"]>;

const watched = new WeakMap<BodyGraph, { signal: AbortSignal }>();

export function bodyGraph(
	ctx: StepContext,
	caller: CallNode,
	called: Flow,
): BodyGraph {
	const placement: StepContext["placement"] =
		caller.device === undefined
			? ctx.placement
			: {
					...ctx.placement,
					deviceFor: (node, run, movedTo) =>
						movedTo
							? ctx.placement.deviceFor(node, run, movedTo)
							: ctx.placement.deviceFor(
									placesItself(node) ? node : caller,
									run,
								),
				};
	const watch = { signal: ctx.signal() };
	const graph = compileFlow(called, {
		...ctx,
		flow: called,
		flowName: caller.flow,
		callPath: [...ctx.callPath, caller.id],
		placement,
		signal: () => watch.signal,
	}).compile();
	watched.set(graph, watch);
	return graph;
}

export async function runBody(input: {
	graph: BodyGraph;
	called: Flow;
	flowName: string;
	inputs: InputValues;
	config: LangGraphRunnableConfig;
	scope: Scope;
	run: BodyRun;
	stopAt: number | null;
	signal: AbortSignal;
}): Promise<BodyEnd> {
	const watch = watched.get(input.graph);
	if (!watch) throw new Error("The body graph was not made by bodyGraph.");
	watch.signal = input.signal;
	const config: LangGraphRunnableConfig = {
		...input.config,
		configurable: {
			...input.config.configurable,
			scope: input.scope,
			run: input.run,
			stopAt: input.stopAt,
		},
	};
	let result: RunStateValues;
	try {
		result = (await input.graph.invoke(
			{ inputs: input.inputs },
			config,
		)) as RunStateValues;
	} catch (error) {
		if (error instanceof CallCut) return { kind: "cut" };
		if (!isGraphInterrupt(error)) throw error;
		const value = error.interrupts[0]?.value as Parked | undefined;
		if (value?.kind !== "parked") return { kind: "paused", interrupt: error };
		if (value.status === "stopped") {
			return {
				kind: "stopped",
				reason: value.reason,
				atStopTime: value.atStopTime === true,
				interrupt: error,
			};
		}
		if (value.stepId === null) {
			return {
				kind: "aborted",
				reason: value.reason ?? "The run was aborted.",
				interrupt: error,
			};
		}
		return {
			kind: "failed",
			reason: value.reason ?? "unknown error",
			endReason: value.endReason ?? "_OTHER",
		};
	}
	const ended = result.ended;
	if (!ended) {
		throw new Error(`The flow "${input.flowName}" ended without an outcome.`);
	}
	const node = input.called.nodes.find((n) => n.id === ended.nodeId);
	if (!node) {
		throw new Error(
			`The flow "${input.flowName}" has no node "${ended.nodeId}".`,
		);
	}
	return {
		kind: "finished",
		node,
		outcome: ended.outcome as Outcome,
		...(ended.result ? { result: ended.result } : {}),
		reason: ended.reason,
		...(ended.report !== undefined ? { report: ended.report } : {}),
		nodes: result.nodes,
		vars: result.vars ?? {},
	};
}

export async function bodyOutputs(
	ctx: StepContext,
	input: {
		called: Flow;
		flowName: string;
		inputs: InputValues;
		scope: Scope;
		run: BodyRun;
	},
	finished?: { nodes: NodeOutputs; vars: Record<string, JsonValue> },
): Promise<StepOutputs> {
	const runState = finished ? null : await ctx.log.state(ctx.run.id);
	const key = scopeKey(input.scope);
	return flowOutputs(input.called, {
		nodes:
			finished?.nodes ?? (runState ? deriveNodeOutputs(runState, key) : {}),
		vars: finished?.vars ?? (runState ? deriveVariables(runState, key) : {}),
		inputs: input.inputs,
		run: {
			...input.run,
			worktree: ctx.run.worktreePath,
			base_ref: ctx.run.baseRef,
			flow: input.flowName,
		},
	});
}

export async function typedOutputs(
	ctx: StepContext,
	step: Pick<OpenStep, "runState" | "warn">,
	body: { called: Flow; flowName: string },
	outputs: StepOutputs,
	seen: OutputsSeen = newOutputsSeen(),
): Promise<
	{ kind: "holds"; outputs: StepOutputs } | { kind: "broken"; error: string }
> {
	const verdict = flowOutputsVerdict(body.called, body.flowName, outputs);
	if (verdict.broken !== null) return { kind: "broken", error: verdict.broken };
	for (const warning of verdict.warnings) {
		if (seen.warned.has(warning.output)) continue;
		seen.warned.add(warning.output);
		await step.warn("shape", warning.message);
	}
	if (!seen.kept && !isTestRun(step.runState)) {
		const types = outputTypes(body.called, body.flowName, outputs);
		if (types.length > 0) {
			seen.kept = true;
			await keepOutputTypes(ctx, body.flowName, types);
		}
	}
	return { kind: "holds", outputs: verdict.values };
}

export type OutputsSeen = { warned: Set<string>; kept: boolean };

export function newOutputsSeen(): OutputsSeen {
	return { warned: new Set(), kept: false };
}

export function failedEndReason(
	ended: Extract<BodyEnd, { kind: "finished" }>,
): string {
	return ended.reason ?? `The flow ended as failed at node "${ended.node.id}".`;
}

export function hasStoppedEdge(flow: Flow, node: FlowNode): boolean {
	return flow.edges.some((e) => e.from === node.id && e.outcome === "stopped");
}
