import {
	type Flow,
	type FlowInputDef,
	type FlowNode,
	type FlowVariableDef,
	nodeOutcomes,
} from "../../flow";
import {
	type NodeOption,
	setInputs,
	setVariables,
	updateNode,
	withOptions,
	withOutputSchema,
	withWrites,
} from "../../flows";
import { isRecord } from "../../json";
import type { VariableWrite } from "../../nodes";
import { typedOutput } from "../../shapes";
import type {
	SuggestedOutcome,
	Suggestion,
	SuggestionKind,
	TextRange,
} from "../contract";

type TextField = { text: string; with(text: string): FlowNode };

function promptField(node: FlowNode): TextField | undefined {
	switch (node.type) {
		case "agent":
		case "decision":
		case "value":
			return {
				text: node.prompt ?? "",
				with: (prompt) => ({ ...node, prompt }),
			};
		default:
			return undefined;
	}
}

function commandField(node: FlowNode): TextField | undefined {
	switch (node.type) {
		case "command":
			return {
				text: node.command,
				with: (command) => ({ ...node, command }),
			};
		case "wait": {
			const { until } = node;
			if (until.kind === "command") {
				return {
					text: until.command,
					with: (command) => ({ ...node, until: { ...until, command } }),
				};
			}
			if (until.kind !== "any") return undefined;
			return {
				text: until.command.command,
				with: (command) => ({
					...node,
					until: { ...until, command: { ...until.command, command } },
				}),
			};
		}
		case "call": {
			const { each } = node;
			if (each?.source.kind !== "command") return undefined;
			return {
				text: each.source.command,
				with: (command) => ({
					...node,
					each: { ...each, source: { kind: "command", command } },
				}),
			};
		}
		default:
			return undefined;
	}
}

export const suggestedCommandOf = (node: FlowNode) => commandField(node)?.text;

export function replaceRange(
	text: string,
	range: TextRange | undefined,
	replacement: string,
): string {
	if (!range) return replacement;
	const start = Math.min(range.start, range.end, text.length);
	const end = Math.min(Math.max(range.start, range.end), text.length);
	return text.slice(0, start) + replacement + text.slice(end);
}

type ApplyOf<K extends SuggestionKind> = (
	suggestion: Extract<Suggestion, { kind: K }>,
	selection?: TextRange,
) => FlowNode;

const NODE_KINDS: {
	[K in SuggestionKind]?: (node: FlowNode) => ApplyOf<K> | undefined;
} = {
	prompt(node) {
		const field = promptField(node);
		return (
			field &&
			(({ text }, selection) =>
				field.with(replaceRange(field.text, selection, text)))
		);
	},
	command(node) {
		const field = commandField(node);
		return field && (({ command }) => field.with(command));
	},
	output: (node) =>
		typedOutput(node) === null
			? undefined
			: ({ output }) => withOutputSchema(node, output),
	set:
		(node) =>
		({ set }) =>
			withWrites(node, set),
	outcomes: (node) =>
		node.type === "agent" || node.type === "decision" ? () => node : undefined,
	rules: (node) =>
		node.type === "decision" && node.by === "rule"
			? ({ rules }) => ({ ...node, options: withRules(node.options, rules) })
			: undefined,
	expression: (node) =>
		node.type === "value" && node.by === "rule"
			? ({ expression }) => ({ ...node, expression })
			: undefined,
	arguments: (node) =>
		node.type === "tool" && node.tool.trim() !== ""
			? (suggestion) => ({ ...node, arguments: suggestion.arguments })
			: undefined,
};

function withRules(
	options: readonly NodeOption[],
	rules: Extract<Suggestion, { kind: "rules" }>["rules"],
): NodeOption[] {
	const byOption = new Map(rules.map((rule) => [rule.option, rule.when]));
	return options.map((option) => {
		const when = byOption.get(option.name)?.trim();
		if (when === undefined) return option;
		const { when: _, ...rest } = option;
		return when === "" ? rest : { ...rest, when };
	});
}

function applierOf<K extends SuggestionKind>(
	kind: K,
	node: FlowNode,
): ApplyOf<K> | undefined {
	return NODE_KINDS[kind]?.(node);
}

export function takesSuggestion(node: FlowNode, kind: SuggestionKind): boolean {
	return applierOf(kind, node) !== undefined;
}

export function applySuggestion(
	flow: Flow,
	nodeId: string | undefined,
	suggestion: Suggestion,
	selection?: TextRange,
): Flow {
	if (suggestion.kind === "description") {
		const { description: _, ...rest } = flow;
		const description = suggestion.description.trim();
		return description === "" ? rest : { ...rest, description };
	}
	if (suggestion.kind === "inputs") return setInputs(flow, suggestion.inputs);
	const node = flow.nodes.find((candidate) => candidate.id === nodeId);
	const apply = node && applierOf(suggestion.kind, node);
	if (!apply) return flow;
	if (suggestion.kind === "outcomes") {
		return applyOutcomes(flow, node.id, suggestion.outcomes);
	}
	const changed = updateNode(flow, node.id, () => apply(suggestion, selection));
	if (suggestion.kind !== "set") return changed;
	const added = newVariables(flow, suggestion.variables);
	return added.length === 0
		? changed
		: setVariables(changed, [...(changed.variables ?? []), ...added]);
}

export function applyOutcomes(
	flow: Flow,
	nodeId: string,
	outcomes: readonly SuggestedOutcome[],
): Flow {
	const node = flow.nodes.find((candidate) => candidate.id === nodeId);
	if (node?.type !== "agent" && node?.type !== "decision") return flow;
	const before = node.type === "decision" ? node.options : [];
	const options: NodeOption[] = outcomes.map(({ from, ...option }) => {
		const old = before.find((o) => o.name === (from ?? option.name));
		return option.when === undefined && old?.when !== undefined
			? { ...option, when: old.when }
			: option;
	});
	const names = new Set(options.map((option) => option.name));
	const moved = new Map<string, string>();
	for (const outcome of outcomes) {
		if (outcome.from && !names.has(outcome.from) && !moved.has(outcome.from))
			moved.set(outcome.from, outcome.name);
	}
	const next = updateNode(flow, nodeId, (current) =>
		current.type === "agent" || current.type === "decision"
			? withOptions(current, options)
			: current,
	);
	return {
		...next,
		edges: next.edges.flatMap((edge) => {
			if (edge.from !== nodeId || names.has(edge.outcome)) return [edge];
			const to = moved.get(edge.outcome);
			return to ? [{ ...edge, outcome: to }] : [];
		}),
	};
}

export function newVariables(
	flow: Flow,
	variables: readonly FlowVariableDef[],
): FlowVariableDef[] {
	const known = new Set((flow.variables ?? []).map((v) => v.name));
	const added: FlowVariableDef[] = [];
	for (const variable of variables) {
		if (known.has(variable.name)) continue;
		known.add(variable.name);
		added.push(variable);
	}
	return added;
}

export type Change = "new" | "changed" | "removed" | "same";

export type OutputFieldChange = {
	name: string;
	type: string;
	description?: string;
	required: boolean;
	change: Change;
};

type Schema = Record<string, unknown>;

function objectOf(value: unknown): Schema | undefined {
	return isRecord(value) ? value : undefined;
}

function propertiesOf(schema: Schema | undefined): [string, Schema][] {
	const properties = objectOf(schema?.properties);
	if (!properties) return [];
	return Object.entries(properties).map(([name, field]) => [
		name,
		objectOf(field) ?? {},
	]);
}

function requiredOf(schema: Schema | undefined): Set<string> {
	const required = schema?.required;
	return new Set(
		Array.isArray(required)
			? required.filter((name): name is string => typeof name === "string")
			: [],
	);
}

export function typeWords(field: Schema): string {
	const type = Array.isArray(field.type)
		? field.type.join(" or ")
		: typeof field.type === "string"
			? field.type
			: field.enum
				? "one of a list"
				: "any";
	if (type === "array") {
		const items = objectOf(field.items);
		return items ? `list of ${typeWords(items)}` : "list";
	}
	return type;
}

export function outputChanges(
	before: Schema | undefined,
	after: Schema,
): OutputFieldChange[] {
	const fieldsOf = (schema: Schema | undefined) => {
		const required = requiredOf(schema);
		return propertiesOf(schema).map(([name, field]) => ({
			name,
			field,
			required: required.has(name),
		}));
	};
	return namedChanges(
		fieldsOf(before),
		fieldsOf(after),
		({ name }) => name,
	).map(({ name, item: { field, required }, change }) => ({
		name,
		type: typeWords(field),
		...(typeof field.description === "string"
			? { description: field.description }
			: {}),
		required,
		change,
	}));
}

export type WriteChange = { write: VariableWrite; change: Change };

function sameWrite(a: VariableWrite, b: VariableWrite): boolean {
	return (
		a.value === b.value &&
		a.expression === b.expression &&
		JSON.stringify(a.on ?? []) === JSON.stringify(b.on ?? [])
	);
}

export function writeChanges(
	before: readonly VariableWrite[],
	after: readonly VariableWrite[],
): WriteChange[] {
	const left = [...before];
	const rows: WriteChange[] = after.map((write) => {
		const at = left.findIndex((old) => old.variable === write.variable);
		if (at === -1) return { write, change: "new" };
		const [old] = left.splice(at, 1);
		return {
			write,
			change: old && sameWrite(old, write) ? "same" : "changed",
		};
	});
	return [
		...rows,
		...left.map((write) => ({ write, change: "removed" as const })),
	];
}

export type NamedChange<T> = { name: string; item: T; change: Change };

export function namedChanges<T>(
	before: readonly T[],
	after: readonly T[],
	nameOf: (item: T) => string,
): NamedChange<T>[] {
	const old = new Map(before.map((item) => [nameOf(item), item]));
	const kept = new Set(after.map(nameOf));
	return [
		...after.map((item) => {
			const name = nameOf(item);
			const previous = old.get(name);
			const change: Change =
				previous === undefined
					? "new"
					: JSON.stringify(previous) === JSON.stringify(item)
						? "same"
						: "changed";
			return { name, item, change };
		}),
		...before
			.filter((item) => !kept.has(nameOf(item)))
			.map((item) => ({
				name: nameOf(item),
				item,
				change: "removed" as const,
			})),
	];
}

export function inputChanges(
	flow: Flow,
	inputs: readonly FlowInputDef[],
): NamedChange<FlowInputDef>[] {
	return namedChanges(flow.inputs, inputs, (input) => input.name);
}

export function argumentChanges(
	node: FlowNode,
	args: Record<string, string>,
): NamedChange<[string, string]>[] {
	const before = node.type === "tool" ? Object.entries(node.arguments) : [];
	return namedChanges(before, Object.entries(args), ([name]) => name);
}

export function ruleChanges(
	flow: Flow,
	nodeId: string,
	rules: Extract<Suggestion, { kind: "rules" }>["rules"],
): NamedChange<NodeOption>[] {
	const before = flow.nodes.find((node) => node.id === nodeId);
	const after = applySuggestion(flow, nodeId, {
		kind: "rules",
		rules,
		note: "",
	}).nodes.find((node) => node.id === nodeId);
	if (before?.type !== "decision" || after?.type !== "decision") return [];
	return namedChanges(before.options, after.options, (option) => option.name);
}

export type OutcomeChange = {
	outcome: NodeOption;
	change: Change;
	from?: string;
};

export function outcomeChanges(
	flow: Flow,
	nodeId: string,
	outcomes: readonly SuggestedOutcome[],
): { outcomes: OutcomeChange[]; droppedEdges: number } {
	const node = flow.nodes.find((candidate) => candidate.id === nodeId);
	const before: NodeOption[] =
		node?.type === "decision"
			? node.options
			: node?.type === "agent"
				? (node.outcomes ?? nodeOutcomes(node).map((name) => ({ name })))
				: [];
	const names = new Set(outcomes.map((outcome) => outcome.name));
	const replaced = new Set<string>();
	const rows: OutcomeChange[] = outcomes.map(({ from, ...outcome }) => {
		const previous = before.find((o) => o.name === outcome.name);
		if (previous) {
			const same =
				previous.description === outcome.description &&
				previous.color === outcome.color &&
				(outcome.when === undefined || previous.when === outcome.when);
			return { outcome, change: same ? "same" : "changed" };
		}
		if (from && !names.has(from) && before.some((o) => o.name === from)) {
			replaced.add(from);
			return { outcome, change: "changed", from };
		}
		return { outcome, change: "new" };
	});
	const removed = before
		.filter((o) => !names.has(o.name) && !replaced.has(o.name))
		.map((outcome) => ({ outcome, change: "removed" as const }));
	const after = applyOutcomes(flow, nodeId, outcomes);
	return {
		outcomes: [...rows, ...removed],
		droppedEdges: flow.edges.length - after.edges.length,
	};
}
