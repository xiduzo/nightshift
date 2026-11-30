import { definitionOf, type Flow, type FlowNode } from "../flow";
import {
	type CalledFlowsOptions,
	type Known,
	knownText,
	walkCalledFlows,
} from "./called-flows";

function nodeSecrets(node: FlowNode, known: Known): readonly string[] {
	return definitionOf(node).secrets(node, (text) => knownText(text, known));
}

export function flowSecrets(
	flow: Flow,
	options: CalledFlowsOptions = {},
): string[] {
	const found = new Set<string>();
	walkCalledFlows(flow, options, (node, known) => {
		for (const name of nodeSecrets(node, known)) found.add(name);
	});
	return [...found];
}
