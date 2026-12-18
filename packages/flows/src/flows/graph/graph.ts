import {
	definitionOf,
	type Flow,
	type FlowInputDef,
	type FlowNode,
	type FlowNodeType,
	type FlowOutputDef,
	type FlowVariableDef,
	NODE_DEFINITIONS,
	nodeOutcomes,
	type Outcome,
	type Policy,
} from "../../flow";
import type { NewNode, NodeDefaults, Position } from "../../nodes";
import { mainOutputField, outputFieldShape } from "../../shapes";
import { takenNames, uniqueEdgeId, uniqueNodeId } from "../names";

export function setPolicyValue<K extends keyof Policy>(
	flow: Flow,
	key: K,
	value: Policy[K] | undefined,
): Flow {
	const next: Partial<Policy> = { ...flow.policy, [key]: value };
	if (value === undefined) delete next[key];
	const empty = Object.keys(next).length === 0;
	return { ...flow, policy: empty ? undefined : next };
}

export function setInputs(flow: Flow, inputs: FlowInputDef[]): Flow {
	return { ...flow, inputs };
}

export function setOutputs(flow: Flow, outputs: FlowOutputDef[]): Flow {
	return { ...flow, outputs };
}

export function setVariables(flow: Flow, variables: FlowVariableDef[]): Flow {
	const { variables: _, ...rest } = flow;
	return variables.length > 0 ? { ...rest, variables } : rest;
}

export type NewNodeKind = {
	[T in FlowNodeType]: keyof (typeof NODE_DEFINITIONS)[T]["newNodes"];
}[FlowNodeType];

const NEW_NODE = Object.fromEntries(
	Object.values(NODE_DEFINITIONS).flatMap((definition) =>
		Object.entries(definition.newNodes),
	),
) as Record<NewNodeKind, NewNode<FlowNode>>;

export function addNode(
	flow: Flow,
	type: NewNodeKind,
	position: Position,
	defaults: NodeDefaults = {},
) {
	const id = uniqueNodeId(flow, NEW_NODE[type].id);
	const node = NEW_NODE[type].create(id, position, defaults);
	const next: Flow = {
		...flow,
		nodes: [...flow.nodes, node],
		start: flow.nodes.length === 0 ? id : flow.start,
	};
	return { flow: next, id };
}

const MAX_NODE_ID = 40;

export function addCalledNode(
	flow: Flow,
	flowName: string,
	position: Position,
	after?: { from: string; outcome: Outcome },
): { flow: Flow; id: string } {
	const id = calledNodeId(flow, flowName);
	const node = { ...NEW_NODE.call.create(id, position, {}), flow: flowName };
	const next: Flow = {
		...flow,
		nodes: [...flow.nodes, node],
		start: flow.nodes.length === 0 ? id : flow.start,
	};
	return {
		flow: after ? spliceInto(next, id, after.from, after.outcome) : next,
		id,
	};
}

function calledNodeId(flow: Flow, flowName: string): string {
	const last = flowName.slice(flowName.lastIndexOf("/") + 1);
	const words = last
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, "_")
		.replace(/^_+|_+$/g, "");
	const named = words === "" ? "call" : words;
	const base = /^[a-z]/.test(named) ? named : `flow_${named}`;
	const trim = (text: string, max: number) =>
		text.slice(0, max).replace(/_+$/, "");
	const taken = takenNames(flow);
	let id = trim(base, MAX_NODE_ID);
	for (let n = 2; taken.has(id); n++) {
		const suffix = `_${n}`;
		id = `${trim(base, MAX_NODE_ID - suffix.length)}${suffix}`;
	}
	return id;
}

export const NEW_NODE_TAKES = Object.fromEntries(
	Object.entries(NEW_NODE).map(([kind, node]) => [kind, node.takes]),
) as Record<NewNodeKind, NewNode<FlowNode>["takes"]>;

export function addNodeAfter(
	flow: Flow,
	kind: NewNodeKind,
	fromId: string,
	position: Position,
	defaults: NodeDefaults = {},
	through?: Outcome,
): { flow: Flow; id: string } {
	const added = addNode(flow, kind, position, defaults);
	const from = flow.nodes.find((node) => node.id === fromId);
	if (!from) return added;
	let next = updateNode(added.flow, added.id, (node) =>
		readingFrom(node, from),
	);
	if (through !== undefined)
		return { flow: spliceInto(next, added.id, fromId, through), id: added.id };
	const outcome = nodeOutcomes(from)[0];
	const taken = next.edges.some(
		(edge) => edge.from === fromId && edge.outcome === outcome,
	);
	if (outcome !== undefined && !taken) {
		next = addEdge(next, fromId, outcome, added.id)?.flow ?? next;
	}
	return { flow: next, id: added.id };
}

function readingFrom(node: FlowNode, from: FlowNode): FlowNode {
	const field = mainOutputField(from);
	const ref = `${from.id}.${field}`;
	return definitionOf(node).takeValue(node, {
		ref,
		list: listIn(from, field),
		path: jsonataPath(ref),
	});
}

function listIn(from: FlowNode, field: string): string {
	const ref = `${from.id}.${field}`;
	const shape = outputFieldShape(from, field);
	if (shape?.type === "array") return ref;
	const properties = shape?.properties;
	if (properties === null || typeof properties !== "object") return ref;
	const lists = Object.entries(properties).filter(
		([, value]) =>
			value !== null &&
			typeof value === "object" &&
			(value as Record<string, unknown>).type === "array",
	);
	return lists.length === 1 ? `${ref}.${lists[0]?.[0]}` : ref;
}

export function updateNode(
	flow: Flow,
	id: string,
	change: (node: FlowNode) => FlowNode,
): Flow {
	return {
		...flow,
		nodes: flow.nodes.map((node) => (node.id === id ? change(node) : node)),
	};
}

export function addEdge(
	flow: Flow,
	from: string,
	outcome: Outcome,
	to: string,
): { flow: Flow; id: string } | null {
	const exists = flow.edges.some(
		(edge) => edge.from === from && edge.outcome === outcome && edge.to === to,
	);
	if (exists) return null;
	const id = uniqueEdgeId(flow, `${from}-${outcome}-${to}`);
	return {
		flow: { ...flow, edges: [...flow.edges, { id, from, outcome, to }] },
		id,
	};
}

function spliceInto(
	flow: Flow,
	id: string,
	from: string,
	outcome: Outcome,
): Flow {
	const old = flow.edges.find(
		(edge) => edge.from === from && edge.outcome === outcome && edge.to !== id,
	);
	if (!old) return addEdge(flow, from, outcome, id)?.flow ?? flow;
	let next = removeEdge(flow, old.id);
	next = addEdge(next, from, outcome, id)?.flow ?? next;
	const added = next.nodes.find((node) => node.id === id);
	const onward = added ? nodeOutcomes(added)[0] : undefined;
	return onward === undefined
		? next
		: (addEdge(next, id, onward, old.to)?.flow ?? next);
}

export function removeEdge(flow: Flow, id: string): Flow {
	return { ...flow, edges: flow.edges.filter((edge) => edge.id !== id) };
}

function jsonataPath(ref: string): string {
	return ref.split(".").map(jsonataName).join(".");
}

const JSONATA_WORDS = new Set([
	"and",
	"or",
	"in",
	"true",
	"false",
	"null",
	"function",
]);

function jsonataName(name: string): string {
	return /^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && !JSONATA_WORDS.has(name)
		? name
		: `\`${name.replace(/`/g, "")}\``;
}
