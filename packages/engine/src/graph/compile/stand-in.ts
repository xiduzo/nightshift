import type { LangGraphRunnableConfig } from "@langchain/langgraph";
import {
	type Flow,
	type FlowNode,
	nodeOutputFields,
	type Outcome,
} from "@nightshift/flows";
import {
	type PinnedOutput,
	type RunState,
	type StepOutputs,
	scopeKey,
} from "../../log";
import type { NodeAction, StepContext } from "../context";
import { scopeOf } from "../route";
import type { RunStateValues } from "../state";
import { RESUME_RULES, runStep } from "../step";

type StandInOf =
	| { kind: "pinned" | "kept"; pin: PinnedOutput }
	| { kind: "skipped"; outcome: Outcome };

function finishedHere(run: RunState, nodeId: string): boolean {
	const top = scopeKey(null);
	for (const step of run.steps.values()) {
		if (
			step.nodeId === nodeId &&
			scopeKey(step.scope) === top &&
			step.endedAt !== null &&
			step.outcome !== "error" &&
			step.outcome !== "stopped" &&
			step.outcome !== "interrupted"
		) {
			return true;
		}
	}
	return false;
}

function keptOf(run: RunState, nodeId: string): StandInOf | null {
	const { kept } = run;
	if (kept === null || !Object.hasOwn(kept.steps, nodeId)) return null;
	const pin = kept.steps[nodeId];
	if (!pin || finishedHere(run, nodeId)) return null;
	return { kind: "kept", pin };
}

function standInOf(run: RunState, nodeId: string): StandInOf | null {
	const { test } = run;
	if (test === null) return keptOf(run, nodeId);
	const pin = Object.hasOwn(test.pinned, nodeId)
		? test.pinned[nodeId]
		: undefined;
	if (pin) return { kind: "pinned", pin };
	const outcome = Object.hasOwn(test.skipped, nodeId)
		? test.skipped[nodeId]
		: undefined;
	return outcome === undefined ? null : { kind: "skipped", outcome };
}

export function skippedOutputs(
	node: FlowNode,
	called: Flow | null,
	outcome: Outcome,
	visit: number,
): StepOutputs {
	const outputs: StepOutputs = {};
	for (const field of nodeOutputFields(node, called)) outputs[field] = null;
	return { ...outputs, outcome, visit };
}

export function withStandIn(
	node: FlowNode,
	ctx: StepContext,
	action: NodeAction,
): NodeAction {
	return async (state: RunStateValues, config: LangGraphRunnableConfig) => {
		if (scopeOf(config) !== null) return action(state, config);
		const standIn = standInOf(await ctx.log.state(ctx.run.id), node.id);
		if (standIn === null) return action(state, config);
		const called = node.type === "call" ? (ctx.flows[node.flow] ?? null) : null;
		return runStep(ctx, node, state, config, {
			rules: RESUME_RULES.fresh,
			standIn: standIn.kind,
			body: async (step) =>
				standIn.kind !== "skipped"
					? {
							kind: "end",
							outcome: standIn.pin.outcome,
							outputs: { ...standIn.pin.outputs, visit: step.visit },
							error: null,
						}
					: {
							kind: "end",
							outcome: standIn.outcome,
							outputs: skippedOutputs(
								node,
								called,
								standIn.outcome,
								step.visit,
							),
							error: null,
						},
		});
	};
}
