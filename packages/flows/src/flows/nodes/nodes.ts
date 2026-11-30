import { FLOW_VERSION, type Flow, type FlowNode } from "../../flow";
import {
	type AgentNode,
	agentNode,
	type CallEach,
	canMakeValue,
	type DecidedBy,
	type DecisionNode,
	decisionDecider,
	type ListSource,
	type NodeDefaults,
	type ToolNode,
	type ValueBy,
	type ValueDeciderName,
	type ValueNode,
	type VariableWrite,
	valueDeciderNameSchema,
	type WaitUntil,
} from "../../nodes";
import { typedOutput } from "../../shapes";

export function withDecidedBy(
	node: DecisionNode,
	by: DecidedBy,
	defaults: NodeDefaults = {},
): DecisionNode {
	if (by === node.by) return node;
	const options = node.options.map(({ when, impact, ...option }) => ({
		...option,
		...(by === "rule" && when !== undefined ? { when } : {}),
		...(by === "person" && impact !== undefined ? { impact } : {}),
	}));
	const {
		lockScreen,
		deadline,
		urgency,
		situation,
		background,
		recommend,
		fillBrief,
		decider: _decider,
		model: _model,
		profile: _profile,
		cascade: _cascade,
		title: _title,
		...rest
	} = node;
	if (by === "model") {
		return {
			...rest,
			by,
			options,
			decider: defaults.decisionDecider ?? decisionDecider({}),
		};
	}
	return {
		...rest,
		...(by === "person" && lockScreen !== undefined ? { lockScreen } : {}),
		...(by === "person" && deadline !== undefined ? { deadline } : {}),
		...(by === "person"
			? withoutUndefined({
					urgency,
					situation,
					background,
					recommend,
					fillBrief,
				})
			: {}),
		by,
		options,
	};
}

function withoutUndefined<T extends Record<string, unknown>>(
	fields: T,
): Partial<T> {
	return Object.fromEntries(
		Object.entries(fields).filter(([, value]) => value !== undefined),
	) as Partial<T>;
}

export function defaultEach(): CallEach {
	return {
		source: emptySource("json"),
		as: "item",
		branch: "per-item",
		haltOn: ["halt"],
	};
}

const FIRST_VALUE_DECIDER = valueDeciderNameSchema
	.options[0] as ValueDeciderName;

export function withValueBy(node: ValueNode, by: ValueBy): ValueNode {
	if (by === node.by) return node;
	const {
		decider,
		model: _model,
		profile: _profile,
		cascade: _cascade,
		choices: _choices,
		attachments: _attachments,
		deadline: _deadline,
		default: _default,
		title: _title,
		urgency: _urgency,
		situation: _situation,
		background: _background,
		fillBrief: _fillBrief,
		...rest
	} = node;
	if (by !== "model") return { ...rest, by };
	return {
		...rest,
		...(node.cascade === undefined ? {} : { cascade: node.cascade }),
		...(node.profile === undefined ? {} : { profile: node.profile }),
		...(node.model === undefined ? {} : { model: node.model }),
		by,
		decider:
			decider !== undefined && canMakeValue(decider)
				? decider
				: FIRST_VALUE_DECIDER,
	};
}

export function emptyUntil(kind: WaitUntil["kind"]): WaitUntil {
	switch (kind) {
		case "duration":
			return { kind: "duration", minutes: 15 };
		case "time":
			return { kind: "time", at: "" };
		case "command":
			return { kind: "command", command: "", everyMinutes: 5 };
		case "signal":
			return { kind: "signal", name: "" };
		case "any":
			return {
				kind: "any",
				signal: { name: "" },
				command: { command: "", everyMinutes: 10 },
			};
		case "url":
			return { kind: "url", url: "", everyMinutes: 5 };
	}
}

export function emptySource(kind: ListSource["kind"]): ListSource {
	switch (kind) {
		case "json":
			return { kind: "json", value: "" };
		case "command":
			return { kind: "command", command: "" };
	}
}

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

export function newElementFlow(as: string, defaults?: NodeDefaults): Flow {
	return {
		version: FLOW_VERSION,
		inputs: [{ name: as, type: "json", required: true }],
		outputs: [],
		start: "worker",
		nodes: [
			{
				...agentNode("worker", { x: 0, y: 0 }, defaults),
				prompt: `Work on {{${as}.title}}.\n\nThe item:\n{{${as}}}`,
			},
		],
		edges: [],
	};
}

export function withConnections(
	node: AgentNode,
	names: readonly string[],
): AgentNode {
	const unique = [...new Set(names)];
	const { connections: _, ...rest } = node;
	return unique.length > 0 ? { ...rest, connections: unique } : rest;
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
