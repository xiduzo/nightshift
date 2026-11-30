import type { Command } from "@langchain/langgraph";
import {
	type CallNode,
	endedLabel,
	personTierIndex,
	runsEach,
} from "@nightshift/flows";
import { messageOf } from "@nightshift/refusal";
import type { InputValues, RunEndReason, StepOutputs } from "../../../log";
import type { Climb } from "../../cascade";
import {
	endedAtReason,
	type NodeAction,
	type NodeKind,
	PLAIN_KIND,
	type StepContext,
	stopAtOf,
} from "../../context";
import { eachOutputs, renderBindings, resolveInputs } from "../../data";
import { scopeOf } from "../../route";
import type { RunStateUpdate } from "../../state";
import {
	abortEnd,
	beginStep,
	doneAndGo,
	entryOf,
	RESUME_RULES,
	resumePoint,
} from "../../step";
import { climbAskNode, climbing, retryAsk } from "../decide";

import {
	type BodyGraph,
	bodyGraph,
	bodyOutputs,
	failedEndReason,
	hasStoppedEdge,
	runBody,
	typedOutputs,
} from "./body";
import { callEachNode } from "./call-each";

export function callNode(node: CallNode, ctx: StepContext): NodeAction {
	if (runsEach(node)) return callEachNode(node, ctx);
	const graphs = new Map<string, BodyGraph>();
	if (node.cascade !== undefined) {
		return climbing(node, ctx, {
			person: retryAsk,
			attempt: (own, climb) => (state, config) =>
				callOnce(ctx, own, graphs, state, config, climb),
		});
	}
	return (state, config) => callOnce(ctx, node, graphs, state, config);
}

async function callOnce(
	ctx: StepContext,
	node: CallNode,
	graphs: Map<string, BodyGraph>,
	state: Parameters<NodeAction>[0],
	config: Parameters<NodeAction>[1],
	climb?: Climb,
): Promise<Command> {
	const runId = ctx.run.id;
	const runState = await ctx.log.state(runId);
	const point = resumePoint(
		node,
		state,
		runState,
		scopeOf(config),
		CALL.resumeRules(node),
	);
	if (point.kind === "done") {
		return doneAndGo(ctx, state, node, point, config, climb);
	}
	const start = entryOf(point);
	const begun = await beginStep(
		ctx,
		node,
		state,
		config,
		climb ? { ...start, climb } : start,
		runState,
	);
	if (begun.kind === "parked") return begun.command;
	const step = begun.step;
	const { stepId, visit } = step;
	const all = (outcome: string, outputs: StepOutputs): StepOutputs => ({
		...outputs,
		ended: outputs.ended ?? "",
		outcome,
		visit,
	});

	const end = (
		outcome: "pass" | "fail" | "error" | "stopped",
		outputs: StepOutputs,
		error: string | null,
		more: { update?: RunStateUpdate; endReason?: RunEndReason } = {},
	): Promise<Command> =>
		step.endAndGo(outcome, all(outcome, outputs), error, more);
	const close = (
		outcome: "error" | "stopped",
		outputs: StepOutputs,
		error: string | null,
	) => step.end(outcome, all(outcome, outputs), error);

	const called = ctx.flows[node.flow];
	if (!called) {
		return end(
			"error",
			{},
			`The flow "${node.flow}" is not in the run's snapshot.`,
		);
	}

	let inputs: InputValues;
	if (step.existing?.call) {
		inputs = step.existing.call.inputs;
	} else {
		try {
			inputs = resolveInputs(
				called.inputs ?? [],
				renderBindings(node.inputs, step.tctx),
				{ what: `The flow "${node.flow}"`, jsonText: "lenient" },
			);
		} catch (error) {
			return end("error", {}, messageOf(error));
		}
		await ctx.log.append({
			type: "FlowCalled",
			runId,
			stepId,
			payload: { flow: node.flow, inputs },
		});
	}

	let graph = graphs.get(node.flow);
	if (!graph) {
		graph = bodyGraph(ctx, node, called);
		graphs.set(node.flow, graph);
	}
	const body = {
		called,
		flowName: node.flow,
		inputs,
		scope: { parentStepId: stepId, itemId: null },
		run: {
			branch: step.tctx.run.branch,
			base_branch: "",
			index: "",
			due_at: step.tctx.run.due_at,
		},
	};
	const ended = await runBody({
		graph,
		config,
		stopAt: stopAtOf(state, config),
		signal: step.signal,
		...body,
	});
	switch (ended.kind) {
		case "paused":
			step.leaveOpen();
			throw ended.interrupt;
		case "cut": {
			const outputs = await bodyOutputs(ctx, body);
			const cut = abortEnd(ctx, node, step.signal, outputs);
			return end(cut.outcome, cut.outputs, cut.error);
		}
		case "stopped": {
			if (ended.atStopTime && hasStoppedEdge(ctx.flow, node)) {
				const outputs = await bodyOutputs(ctx, body);
				return end("stopped", outputs, null, { update: { wrappingUp: true } });
			}
			await close("stopped", {}, null);
			throw ended.interrupt;
		}
		case "aborted":
			await close("error", {}, ended.reason);
			throw ended.interrupt;
		case "failed": {
			const outputs = await bodyOutputs(ctx, body);
			return end("fail", outputs, ended.reason, {
				endReason: ended.endReason,
			});
		}
		case "finished": {
			let outputs = await bodyOutputs(ctx, body, ended);
			const label = endedLabel(ended.node, ended.outcome);
			const own: StepOutputs =
				ended.result !== undefined
					? {
							ended: label,
							end_message: ended.reason ?? "",
							end_report: ended.report ?? "",
						}
					: { ended: label };
			const failed = ended.result === "failed";
			if (!failed) {
				const typed = await typedOutputs(ctx, step, body, outputs);
				if (typed.kind === "broken") {
					return end("error", { ...outputs, ...own }, typed.error);
				}
				outputs = typed.outputs;
			}
			return end(
				failed ? "fail" : "pass",
				{ ...outputs, ...own },
				failed ? failedEndReason(ended) : null,
			);
		}
	}
}

export const CALL: NodeKind<CallNode> = {
	...PLAIN_KIND,
	type: "call",
	make: callNode,
	works: (node) =>
		node.each !== undefined &&
		((node.each.branch ?? "per-item") === "per-item" ||
			node.each.source.kind !== "json")
			? "worktree"
			: null,
	resumeRules: (node) =>
		runsEach(node) ? RESUME_RULES.callEach : RESUME_RULES.call,
	endSentence: (node, outcome) =>
		outcome === (runsEach(node) ? "done" : "pass")
			? null
			: endedAtReason(node, outcome),
	logsCommandOutput: (node) => node.each?.source.kind === "command",
	aux: (node) =>
		personTierIndex(node) !== null ? [{ kind: "ask", make: climbAskNode }] : [],
	cutShortOutputs: (open, node, outcome) => {
		const each = node ? runsEach(node) : open.items.length > 0;
		return each
			? eachOutputs({
					items: open.items,
					visit: open.visit,
					outcome,
					waiting: [],
				})
			: { outcome, ended: "", visit: open.visit };
	},
};
