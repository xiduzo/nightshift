import type { DecisionInput, DecisionResult } from "@nightshift/agents/types";
import {
	type DecisionNode,
	type DecisionTier,
	decisionDecider,
	optionProblem,
	renderTemplate,
} from "@nightshift/flows";

import type { Device } from "../../../../device";
import type { StepOutputs } from "../../../../log";
import type { Climb } from "../../../cascade";
import {
	isWaitKind,
	STOP_GRACE_MS,
	type StepContext,
	stepFailure,
} from "../../../context";
import {
	type BodyResult,
	deciderCostSource,
	RESUME_RULES,
	runStep,
	type StepHandle,
	warnDeciderCost,
} from "../../../step";

import { type Chooser, decisionOutputs, visibleOptions } from "./chooser";

export function modelChooser(
	node: DecisionNode,
	ctx: StepContext,
	climb?: Climb<DecisionTier>,
): Chooser {
	return (state, config) =>
		runStep(ctx, node, state, config, {
			rules: RESUME_RULES.model,
			outputs: (step) => decisionOutputs("", "", step.visit),
			body: (step) => decide(node, step, climb),
			...(climb ? { climb } : {}),
		});
}

async function decide(
	node: DecisionNode,
	step: StepHandle,
	climb?: Climb<DecisionTier>,
): Promise<BodyResult> {
	const { visit, signal } = step;
	const prompt = renderTemplate(node.prompt, step.tctx);
	const options = visibleOptions(node);
	const decider = (await step.device.capabilities()).decider;
	if (!decider) {
		return {
			kind: "end",
			outcome: "error",
			outputs: decisionOutputs("error", "", visit),
			error: "No decider is configured for Decision nodes.",
		};
	}
	const own = node.decider === undefined ? decider.builtin?.decider : undefined;
	const picker = own?.decider ?? decisionDecider(node);
	const model =
		node.model ?? own?.model ?? decider.defaultModels[picker].decision;
	const address = node.address ?? own?.address;
	step.record(null, {
		type: "decision-start",
		prompt,
		labels: options.map((option) => option.name),
		model,
	});
	const result = await decideWithin(
		step.device,
		{
			decider: picker,
			prompt,
			labels: options,
			model,
			...(address !== undefined ? { address } : {}),
			signal,
		},
		signal,
	);
	const cost = {
		costUsd: result.costUsd,
		costSource: deciderCostSource(result),
	};
	await warnDeciderCost(step, cost.costSource, "decision", model);
	if (result.kind === "decided") {
		step.record(null, {
			type: "decision",
			label: result.label,
			notes: result.notes,
		});
	}
	const note = result.kind === "decided" ? result.notes : "";
	const sure: StepOutputs =
		result.kind === "decided" && result.probability !== undefined
			? { confidence: result.probability }
			: {};
	const end = (
		outcome: string,
		error: string | null,
		more: StepOutputs = {},
	): BodyResult => ({
		kind: "end",
		outcome,
		outputs: {
			...decisionOutputs(outcome, note, visit),
			...(climb ? sure : {}),
			...more,
		},
		error,
		...cost,
	});
	if (signal.aborted) {
		return {
			kind: "aborted",
			outputs: decisionOutputs("", note, visit),
			...cost,
		};
	}
	if (result.kind === "error") {
		if (isWaitKind(result.errorKind)) {
			return {
				kind: "wait",
				reason: result.errorKind,
				message: result.message,
				resetAt: null,
				harnessSessionId: null,
				...cost,
			};
		}
		return end("error", `The decider failed: ${result.message}`);
	}
	const problem = optionProblem(node.options, result.label);
	if (problem !== null) return end("error", problem);
	const minimum = climb?.tier.minConfidence;
	if (
		minimum !== undefined &&
		result.probability !== undefined &&
		result.probability < minimum
	) {
		return end("fail", null, { pick: result.label });
	}
	return end(result.label, null);
}

function decideWithin(
	device: Pick<Device, "decide">,
	input: DecisionInput,
	signal: AbortSignal,
): Promise<DecisionResult> {
	return withinGrace(
		() =>
			device.decide(input).catch(
				(error): DecisionResult => ({
					kind: "error",
					errorKind: "harness",
					message: stepFailure(error, "a decider"),
					costUsd: null,
				}),
			),
		signal,
		() => ({
			kind: "error",
			errorKind: "aborted",
			message: "The decider did not stop when Night Shift asked it to.",
			costUsd: null,
		}),
	);
}

export async function withinGrace<T>(
	ask: () => Promise<T>,
	signal: AbortSignal,
	late: () => T,
): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	let onAbort: (() => void) | undefined;
	const expired = new Promise<T>((resolve) => {
		onAbort = () => {
			timer = setTimeout(() => resolve(late()), STOP_GRACE_MS);
		};
		if (signal.aborted) onAbort();
		else signal.addEventListener("abort", onAbort, { once: true });
	});
	try {
		return await Promise.race([ask(), expired]);
	} finally {
		clearTimeout(timer);
		if (onAbort) signal.removeEventListener("abort", onAbort);
	}
}
