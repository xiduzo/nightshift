import type { DecisionNode } from "@nightshift/flows";
import type { GateChoice, StepOutputs } from "../../../../log";
import type { NodeAction } from "../../../context";

export type Chooser = NodeAction;

export function decisionOutputs(
	outcome: string,
	note: string,
	visit: number,
): StepOutputs {
	return { outcome, note, visit };
}

export function visibleOptions(
	node: DecisionNode,
): { name: string; description?: string }[] {
	return node.options.map((option) =>
		option.description === undefined
			? { name: option.name }
			: { name: option.name, description: option.description },
	);
}

export function gateChoices(node: DecisionNode): GateChoice[] {
	return node.options.map(({ name, description, color }) => ({
		name,
		...(description === undefined ? {} : { description }),
		...(color === undefined ? {} : { color }),
	}));
}
