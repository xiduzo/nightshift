import {
	evaluateRule,
	type JsonValue,
	type ValueNode,
} from "@nightshift/flows";
import { schemaProblem } from "@nightshift/flows/json-schema";
import { messageOf } from "@nightshift/refusal";
import type { StepContext } from "../../../context";
import { RESUME_RULES, runStep } from "../../../step";

import {
	endWithoutValue,
	endWithValue,
	type Producer,
	valueOutputs,
} from "./producer";

export function ruleProducer(node: ValueNode, ctx: StepContext): Producer {
	return (state, config) =>
		runStep(ctx, node, state, config, {
			rules: RESUME_RULES.fresh,
			outputs: (step) => valueOutputs("", null, "", step.visit),
			async body(step) {
				const expression = node.expression ?? "";
				step.record(null, {
					type: "value-start",
					by: "rule",
					source: expression,
					model: null,
				});
				const invalid = schemaProblem(node.output);
				if (invalid !== null) {
					return {
						kind: "end",
						outcome: "error",
						outputs: valueOutputs("error", null, "", step.visit),
						error: invalid,
					};
				}
				let result: JsonValue | undefined;
				try {
					result = await evaluateRule(expression, step.tctx);
				} catch (error) {
					return endWithoutValue(
						step,
						`The expression failed: ${ruleMessage(error)}`,
					);
				}
				return endWithValue(step, node, plainJson(result), "");
			},
		});
}

function ruleMessage(error: unknown): string {
	if (
		typeof error === "object" &&
		error !== null &&
		"message" in error &&
		typeof error.message === "string"
	) {
		return error.message;
	}
	return messageOf(error);
}

function plainJson(result: JsonValue | undefined): JsonValue | null {
	if (result === undefined) return null;
	return JSON.parse(JSON.stringify(result)) as JsonValue;
}
