import { FLOW_VERSION, type Flow, type FlowNode } from "../../flow";
import {
	agentNode,
	type NodeDefaults,
	type ToolNode,
	type VariableWrite,
} from "../../nodes";
import { typedOutput } from "../../shapes";

export function withWrites<T extends FlowNode>(
	node: T,
	set: VariableWrite[],
): T {
	const { set: _, ...rest } = node;
	return (set.length > 0 ? { ...rest, set } : rest) as T;
}

export function withOutputSchema<T extends FlowNode>(
	node: T,
	output: Record<string, unknown> | undefined,
): T {
	if (typedOutput(node) === null) return node;
	const {
		output: kept,
		outputInferred: _,
		...rest
	} = node as T & { output?: Record<string, unknown>; outputInferred?: true };
	const schema = output ?? (node.type === "value" ? kept : undefined);
	return (schema === undefined ? rest : { ...rest, output: schema }) as T;
}

export function withTool(
	node: ToolNode,
	tool: string,
	outputSchema?: Record<string, unknown>,
): ToolNode {
	if (node.output !== undefined && node.outputInferred !== true) {
		return { ...node, tool };
	}
	const { output: _, outputInferred: __, ...rest } = node;
	return outputSchema === undefined
		? { ...rest, tool }
		: { ...rest, tool, output: outputSchema, outputInferred: true };
}

export function newFlow(defaults?: NodeDefaults): Flow {
	return {
		version: FLOW_VERSION,
		inputs: [],
		outputs: [],
		start: "worker",
		nodes: [agentNode("worker", { x: 0, y: 0 }, defaults)],
		edges: [],
	};
}

export function missingConnections(
	node: FlowNode,
	known: readonly string[],
): string[] {
	const named =
		node.type === "agent"
			? (node.connections ?? [])
			: node.type === "tool" && node.connection !== ""
				? [node.connection]
				: [];
	return named.filter((name) => !known.includes(name));
}
