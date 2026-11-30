import { chooseByRule, type DecisionNode } from "@nightshift/flows";

import type { StepContext } from "../../../context";
import { RESUME_RULES, runStep } from "../../../step";

import { type Chooser, decisionOutputs } from "./chooser";

export function ruleChooser(node: DecisionNode, ctx: StepContext): Chooser {
	return (state, config) =>
		runStep(ctx, node, state, config, {
			rules: RESUME_RULES.fresh,
			outputs: (step) => decisionOutputs("", "", step.visit),
			async body(step) {
				const outcome = await chooseByRule(node.options, step.tctx);
				step.record(null, {
					type: "rule",
					matched: outcome.matched,
					evaluated: outcome.evaluated,
				});
				if (outcome.matched === null) {
					return {
						kind: "end",
						outcome: "error",
						outputs: decisionOutputs("error", "", step.visit),
						error:
							"No option matched: no rule held, and no option is without a rule.",
					};
				}
				return {
					kind: "end",
					outcome: outcome.matched,
					outputs: decisionOutputs(outcome.matched, "", step.visit),
					error: null,
				};
			},
		});
}
