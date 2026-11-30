import type { ValueResult } from "@nightshift/agents/types";
import {
	acceptsValue,
	canMakeValue,
	type JsonValue,
	renderTemplate,
	type ValueNode,
	type ValueTier,
	valueDecider,
} from "@nightshift/flows";
import { schemaProblem } from "@nightshift/flows/json-schema";
import { messageOf } from "@nightshift/refusal";
import { type Climb, trailData } from "../../../cascade";
import { isWaitKind, type StepContext, stepFailure } from "../../../context";
import {
	type BodyResult,
	deciderCostSource,
	RESUME_RULES,
	runStep,
	type StepHandle,
	warnDeciderCost,
} from "../../../step";

import { withinGrace } from "../../decide";
import {
	endWithoutValue,
	endWithValue,
	type Producer,
	valueOutputs,
} from "./producer";

export function modelProducer(
	node: ValueNode,
	ctx: StepContext,
	climb?: Climb<ValueTier>,
): Producer {
	return (state, config) =>
		runStep(ctx, node, state, config, {
			rules: RESUME_RULES.model,
			outputs: (step) => valueOutputs("", null, "", step.visit),
			body: async (step) => {
				const made = await make(node, step);
				return climb ? accepted(made, climb.tier, step) : made;
			},
			...(climb ? { climb } : {}),
		});
}

async function accepted(
	made: BodyResult,
	tier: ValueTier,
	step: StepHandle,
): Promise<BodyResult> {
	const rule = tier.accept?.trim() ?? "";
	if (made.kind !== "end" || made.outcome !== "pass" || rule === "") {
		return made;
	}
	let why: string | null = null;
	try {
		if (!(await acceptsValue(rule, made.outputs.data as JsonValue))) {
			why = `The value does not pass the accept rule of the tier: ${rule}`;
		}
	} catch (error) {
		why = `The accept rule of the tier failed: ${messageOf(error)}`;
	}
	if (why === null) return made;
	step.record(null, { type: "value", data: null, problem: why });
	return {
		...made,
		outcome: "fail",
		outputs: {
			...made.outputs,
			...valueOutputs("fail", null, why, step.visit),
		},
	};
}

async function make(node: ValueNode, step: StepHandle): Promise<BodyResult> {
	const { visit, signal } = step;
	const prompt = renderTemplate(node.prompt ?? "", step.tctx);
	const fail = (error: string): BodyResult => ({
		kind: "end",
		outcome: "error",
		outputs: valueOutputs("error", null, "", visit),
		error,
	});
	const decider = (await step.device.capabilities()).decider;
	if (!decider?.values) {
		return fail("No decider is configured for Value nodes.");
	}
	const chosen =
		node.decider === undefined ? decider.builtin?.decider : undefined;
	const own = chosen && canMakeValue(chosen.decider) ? chosen : undefined;
	const maker = own?.decider ?? valueDecider(node);
	const model = node.model ?? own?.model ?? decider.defaultModels[maker].value;
	const address = node.address ?? own?.address;
	step.record(null, {
		type: "value-start",
		by: "model",
		source: prompt,
		model,
	});
	const invalid = schemaProblem(node.output);
	if (invalid !== null) return fail(invalid);
	const ask = () =>
		step.device.decide({
			decider: maker,
			prompt,
			output: node.output,
			model,
			...(address !== undefined ? { address } : {}),
			signal,
		});
	const result = await withinGrace(
		() =>
			ask().catch(
				(error): ValueResult => ({
					kind: "error",
					errorKind: "harness",
					message: stepFailure(error, `the decider of node "${node.id}"`),
					costUsd: null,
				}),
			),
		signal,
		() => lateResult("The decider did not stop when Night Shift asked it to."),
	);
	const cost = {
		costUsd: result.costUsd,
		costSource: deciderCostSource(result),
	};
	await warnDeciderCost(step, cost.costSource, "value", model);
	if (signal.aborted) {
		return {
			kind: "aborted",
			outputs: valueOutputs("", null, "", visit),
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
		return endWithoutValue(step, `The model failed: ${result.message}`, cost);
	}
	return {
		...(await endWithValue(step, node, result.data, "", cost)),
		trail: trailData(result.data as JsonValue),
	};
}

function lateResult(message: string): ValueResult {
	return { kind: "error", errorKind: "aborted", message, costUsd: null };
}
