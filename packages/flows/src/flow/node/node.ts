import {
	agentDefinition,
	type CallEachNode,
	callDefinition,
	callEachOutputFields,
	cascadeOutputFields,
	commandDefinition,
	confidenceField,
	convertDefinition,
	type DecidedBy,
	decisionDefinition,
	endDefinition,
	type HeldText,
	joinDefinition,
	leaseDefinition,
	mapTexts,
	type NodeDefinition,
	type NodeFamily,
	type NodeText,
	nodeBaseTexts,
	type OutcomeColor,
	serviceDefinition,
	sinceLastRunDefinition,
	type TextRewrite,
	textsIn,
	toolDefinition,
	valueDefinition,
	waitDefinition,
	webRequestDefinition,
} from "../../nodes";
import type {
	Flow,
	FlowInput,
	FlowNode,
	FlowNodeType,
	Outcome,
} from "../schema";

export const NODE_DEFINITIONS = {
	agent: agentDefinition,
	command: commandDefinition,
	decision: decisionDefinition,
	call: callDefinition,
	value: valueDefinition,
	wait: waitDefinition,
	tool: toolDefinition,
	end: endDefinition,
	join: joinDefinition,
	lease: leaseDefinition,
	service: serviceDefinition,
	"since-last-run": sinceLastRunDefinition,
	convert: convertDefinition,
	"web-request": webRequestDefinition,
} as const;

type NodeInput = FlowInput["nodes"][number];

type DefinitionOf<T extends FlowNodeType> = NodeDefinition<
	Extract<FlowNode, { type: T }>,
	Extract<NodeInput, { type: T }>
>;

type NodeDefinitions = { readonly [T in FlowNodeType]: DefinitionOf<T> };

const DEFINITIONS: NodeDefinitions = NODE_DEFINITIONS;

export function definitionOf<T extends FlowNodeType>(node: {
	type: T;
}): DefinitionOf<T> {
	return DEFINITIONS[node.type];
}

const NODE_TYPES = Object.keys(NODE_DEFINITIONS) as FlowNodeType[];

function byType<V>(fact: (type: FlowNodeType) => V): {
	readonly [T in FlowNodeType]: V;
} {
	return Object.fromEntries(NODE_TYPES.map((type) => [type, fact(type)])) as {
		readonly [T in FlowNodeType]: V;
	};
}

export const NODE_TYPE_LABEL = byType((type) => NODE_DEFINITIONS[type].label);

export const NODE_FAMILY: { readonly [T in FlowNodeType]: NodeFamily } = byType(
	(type) => NODE_DEFINITIONS[type].family,
);

export const DECISION_LABEL = {
	person: "Gate",
	rule: "Branch",
	model: "Decision",
} as const satisfies Record<DecidedBy, string>;

export function runsEach(node: FlowNode): node is CallEachNode {
	return node.type === "call" && node.each !== undefined;
}

export function nodeOutcomes(node: FlowNode): readonly Outcome[] {
	return definitionOf(node).outcomes(node);
}

export function endsFlow(node: FlowNode, outcome: Outcome): boolean {
	return definitionOf(node).endsFlow(node, outcome);
}

export function endedLabel(node: FlowNode, outcome: Outcome): string {
	return definitionOf(node).endedLabel(node, outcome);
}

export function touchesDevice(node: FlowNode): boolean {
	return definitionOf(node).touchesDevice(node);
}

export function standsIn(node: Pick<FlowNode, "type">): boolean {
	return definitionOf(node).standsIn;
}

export function standInOutcomes(node: FlowNode): readonly Outcome[] {
	return nodeOutcomes(node).filter((outcome) => outcome !== "stopped");
}

export function outcomeColor(
	node: FlowNode,
	outcome: Outcome,
): OutcomeColor | undefined {
	return definitionOf(node).outcomeColor(node, outcome);
}

export const outputFieldsByType = byType(
	(type) => NODE_DEFINITIONS[type].outputFields,
) as {
	readonly [T in FlowNodeType]: (typeof NODE_DEFINITIONS)[T]["outputFields"];
};

export const jsonOutputFields = ["data", "results", "headers", "body"] as const;

export function nodeOutputFields(
	node: FlowNode,
	called?: Flow | null,
): readonly string[] {
	if (runsEach(node)) return callEachOutputFields;
	const fields: readonly string[] = [
		...definitionOf(node).outputFields,
		...cascadeFieldsOf(node),
	];
	if (node.type !== "call" || !called) return fields;
	const outputs = called.outputs
		.map((output) => output.name)
		.filter((name) => !fields.includes(name));
	return [...fields, ...outputs];
}

function cascadeFieldsOf(node: FlowNode): readonly string[] {
	if (!("cascade" in node) || node.cascade === undefined) return [];
	return node.type === "decision"
		? [...cascadeOutputFields, confidenceField]
		: cascadeOutputFields;
}

const HELD_TEXTS = byType((type): readonly NodeText[] => [
	...NODE_DEFINITIONS[type].texts,
	...nodeBaseTexts,
]);

export function nodeTexts(node: FlowNode): HeldText[] {
	return textsIn(node, HELD_TEXTS[node.type]);
}

export function mapNodeTexts(node: FlowNode, rewrite: TextRewrite): FlowNode {
	return mapTexts(node, HELD_TEXTS[node.type], rewrite);
}
