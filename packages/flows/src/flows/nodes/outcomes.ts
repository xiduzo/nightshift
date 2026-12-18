import {
	type Flow,
	type FlowEdge,
	type FlowNode,
	nodeOutcomes,
	type Outcome,
} from "../../flow";
import {
	type AgentNode,
	type CommandExit,
	type CommandNode,
	commandExits,
	type DecisionNode,
	type DecisionTier,
	isPersonTier,
	type PersonTier,
	type WaitNode,
} from "../../nodes";
import { updateNode } from "../graph";

export type NodeOption = DecisionNode["options"][number] & {
	code?: CommandExit["code"];
};
export type OptionNode = DecisionNode | AgentNode | CommandNode | WaitNode;

export function isOptionNode(node: FlowNode): node is OptionNode {
	return (
		node.type === "decision" ||
		node.type === "agent" ||
		node.type === "command" ||
		node.type === "wait"
	);
}

export function nodeOptions(node: OptionNode): NodeOption[] {
	if (node.type === "decision") return node.options;
	if (node.type === "command") return commandExits(node);
	return node.outcomes ?? [];
}

export function withOptions<T extends OptionNode>(
	node: T,
	options: NodeOption[],
): T {
	if (node.type === "decision") return { ...node, options };
	if (node.type === "command") {
		const exits = options.map(({ name, code, description, color }) => ({
			name,
			...(code === undefined ? {} : { code }),
			...(description === undefined ? {} : { description }),
			...(color === undefined ? {} : { color }),
		}));
		return { ...node, exits };
	}
	if (node.type === "wait") {
		const { outcomes: _, ...rest } = node;
		if (options.length === 0) return rest as T;
		const outcomes = options.map(({ code: _code, ...option }) => option);
		return { ...rest, outcomes } as T;
	}
	return { ...node, outcomes: options };
}

function changeOptions(
	flow: Flow,
	nodeId: string,
	change: (options: NodeOption[]) => NodeOption[],
): Flow {
	return updateNode(flow, nodeId, (node) =>
		isOptionNode(node) ? withOptions(node, change(nodeOptions(node))) : node,
	);
}

type GatePart = DecisionNode | PersonTier;

function changeGateParts(
	node: DecisionNode,
	change: <T extends GatePart>(part: T, tier: number | null) => T,
): DecisionNode {
	const own = change(node, null);
	if (!own.cascade) return own;
	return {
		...own,
		cascade: own.cascade.map((tier: DecisionTier | PersonTier, at) =>
			isPersonTier(tier) ? change(tier, at) : tier,
		),
	};
}

function renameInGate(
	node: DecisionNode,
	from: string,
	to: string,
): DecisionNode {
	return changeGateParts(node, (part) => {
		let next = part;
		if (next.recommend?.option === from) {
			next = { ...next, recommend: { ...next.recommend, option: to } };
		}
		if (next.deadline?.choose === from) {
			next = { ...next, deadline: { ...next.deadline, choose: to } };
		}
		return next;
	});
}

export function renameOutcome(
	flow: Flow,
	nodeId: string,
	index: number,
	to: Outcome,
): Flow {
	const node = flow.nodes.find((candidate) => candidate.id === nodeId);
	if (!node || !isOptionNode(node)) return flow;
	const from = nodeOptions(node)[index]?.name;
	if (from === undefined || from === to) return flow;
	const renamed = changeOptions(flow, nodeId, (options) =>
		options.map((option, at) =>
			at === index ? { ...option, name: to } : option,
		),
	);
	const next =
		node.type === "decision"
			? updateNode(renamed, nodeId, (current) =>
					current.type === "decision"
						? renameInGate(current, from, to)
						: current,
				)
			: renamed;
	return {
		...next,
		edges: next.edges.map((edge) =>
			edge.from === nodeId && edge.outcome === from
				? { ...edge, outcome: to }
				: edge,
		),
	};
}

export function setAgentOutcomes(
	flow: Flow,
	nodeId: string,
	outcomes: NodeOption[] | undefined,
): { flow: Flow; dropped: FlowEdge[]; previous: NodeOption[] | undefined } {
	const node = flow.nodes.find((candidate) => candidate.id === nodeId);
	if (node?.type !== "agent") return { flow, dropped: [], previous: undefined };
	const { outcomes: previous, ...rest } = node;
	const changed: AgentNode = outcomes ? { ...rest, outcomes } : rest;
	const kept = new Set(nodeOutcomes(changed));
	const dropped = flow.edges.filter(
		(edge) => edge.from === nodeId && !kept.has(edge.outcome),
	);
	const next = updateNode(flow, nodeId, () => changed);
	return {
		flow: {
			...next,
			edges: next.edges.filter((edge) => !dropped.includes(edge)),
		},
		dropped,
		previous,
	};
}
