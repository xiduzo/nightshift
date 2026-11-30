import {
	type Flow,
	type FlowNode,
	jsonOutputFields,
	nodeOutputFields,
	runsEach,
} from "../flow";
import { isRecord } from "../json";
import { isKitName, kitFlow } from "../kits";
import { commandHasData } from "../nodes";
import { inputShape, outputFieldShape, variableShape } from "../shapes";
import { runFields } from "../template";
import type { ProjectFlowMap } from "./issues";

export type TemplateField = {
	name: string;
	ref: string;
	json: boolean;
	description?: string;
	output?: boolean;
	keys?: readonly TemplateField[];
	schema?: Record<string, unknown>;
};

export type TemplateNode = {
	id: string;
	fields: readonly TemplateField[];
	open: boolean;
};

export type TemplateScope = {
	inputs: readonly TemplateField[];
	vars: readonly TemplateField[] | null;
	nodes: readonly TemplateNode[];
	run: readonly TemplateField[];
};

export type TemplateScopeOptions = {
	flows?: ProjectFlowMap;
	initialValue?: boolean;
};

export function templateScope(
	flow: Flow,
	options: TemplateScopeOptions = {},
): TemplateScope {
	const run = runFields.map((name) => ({
		name,
		ref: `run.${name}`,
		json: false,
	}));
	const inputs = flow.inputs.map((input) =>
		withShape(
			{
				name: input.name,
				ref: input.name,
				json: input.type === "json",
				...described(input.description ?? input.label),
			},
			inputShape(input),
		),
	);
	if (options.initialValue) return { inputs, vars: null, nodes: [], run };
	const vars = (flow.variables ?? []).map((variable) =>
		withShape(
			{
				name: variable.name,
				ref: `vars.${variable.name}`,
				json: variable.type === "json",
				...described(variable.description),
			},
			variableShape(variable),
		),
	);
	const nodes = new Map<string, TemplateNode>();
	for (const node of flow.nodes) {
		if (!nodes.has(node.id)) {
			nodes.set(node.id, templateNode(node, options.flows));
		}
	}
	return { inputs, vars, nodes: [...nodes.values()], run };
}

export function readsName(scope: TemplateScope, name: string): boolean {
	if (name === "run") return true;
	if (name === "vars") return scope.vars !== null;
	return (
		scope.inputs.some((input) => input.name === name) ||
		scope.nodes.some((node) => node.id === name)
	);
}

function templateNode(
	node: FlowNode,
	flows: ProjectFlowMap | undefined,
): TemplateNode {
	const json: readonly string[] = jsonOutputFields;
	const field = (name: string): TemplateField => ({
		name,
		ref: `${node.id}.${name}`,
		json: json.includes(name),
	});
	if (node.type === "call" && !runsEach(node)) {
		const called = calledFlow(node.flow, flows);
		if (called === undefined) {
			return {
				id: node.id,
				fields: nodeOutputFields(node).map(field),
				open: true,
			};
		}
		const own: readonly string[] = nodeOutputFields(node);
		const fields = nodeOutputFields(node, called).map((name) => {
			const shape = outputFieldShape(node, name, called);
			if (own.includes(name)) return withShape(field(name), shape);
			const output = called.outputs.find(
				(candidate) => candidate.name === name,
			);
			return withShape(
				{
					...field(name),
					json: true,
					output: true,
					...described(output?.description),
				},
				shape,
			);
		});
		return { id: node.id, fields, open: false };
	}
	const called = node.type === "call" ? calledFlow(node.flow, flows) : null;
	const fields = nodeOutputFields(node)
		.filter(
			(name) =>
				!(node.type === "command" && name === "data" && !commandHasData(node)),
		)
		.map((name) =>
			withShape(field(name), outputFieldShape(node, name, called)),
		);
	return { id: node.id, fields, open: false };
}

function withShape(
	field: TemplateField,
	schema: Record<string, unknown> | undefined,
): TemplateField {
	if (schema === undefined) return field;
	const keys = field.json ? schemaFields(schema, field.ref) : [];
	return keys.length > 0 ? { ...field, schema, keys } : { ...field, schema };
}

export function calledFlow(
	name: string,
	flows: ProjectFlowMap | undefined,
): Flow | undefined {
	if (isKitName(name)) return kitFlow(name);
	if (flows === undefined || !Object.hasOwn(flows, name)) return undefined;
	return flows[name] ?? undefined;
}

export function schemaFields(schema: unknown, base: string): TemplateField[] {
	if (!schema || typeof schema !== "object") return [];
	const properties = (schema as { properties?: unknown }).properties;
	if (!properties || typeof properties !== "object") return [];
	return Object.entries(properties as Record<string, unknown>)
		.filter(([name]) => /^[A-Za-z0-9_-]+$/.test(name))
		.map(([name, field]) => {
			const shape = isRecord(field) ? field : undefined;
			const type = shape?.type;
			return {
				name,
				ref: `${base}.${name}`,
				json: type === "array" || type === "object",
				...(shape === undefined ? {} : { schema: shape }),
			};
		});
}

function described(description: string | undefined): {
	description?: string;
} {
	return description === undefined ? {} : { description };
}
