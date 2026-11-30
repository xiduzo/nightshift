import { type Flow, type FlowNode, mapNodeTexts } from "../../flow";
import { mapTexts, type NodeText, type TextRewrite } from "../../nodes";
import {
	rewriteRuleNames,
	rewriteRuleVariables,
	type TemplateRef,
	templateRefs,
} from "../../template";

const REF_NAME = /^[a-z][a-z0-9_]*$/;
const REF_KEY = /^[A-Za-z0-9_-]+$/;

export function rewriteRefs(
	text: string,
	rename: (ref: TemplateRef) => string | undefined,
): string {
	let out = "";
	let cursor = 0;
	for (const ref of templateRefs(text)) {
		const at = text.indexOf(ref.raw, cursor);
		out += text.slice(cursor, at) + (rename(ref) ?? ref.raw);
		cursor = at + ref.raw.length;
	}
	return out + text.slice(cursor);
}

function rewriteByPattern(
	text: string,
	prefix: string,
	from: string,
	to: string,
): string {
	const reference = new RegExp(
		`(\\{\\{\\s*${prefix})${from}(?=(?:\\.[A-Za-z0-9_-]+)*\\s*\\}\\})`,
		"g",
	);
	return text.replace(reference, `$1${to}`);
}

export function renameRefs(text: string, from: string, to: string): string {
	if (!REF_NAME.test(from)) return rewriteByPattern(text, "", from, to);
	return rewriteRefs(text, (ref) => {
		if (ref.name !== from) return undefined;
		const at = ref.raw.indexOf(from);
		return ref.raw.slice(0, at) + to + ref.raw.slice(at + from.length);
	});
}

export function renameVarRefs(text: string, from: string, to: string): string {
	if (!REF_KEY.test(from)) return rewriteByPattern(text, "vars\\.", from, to);
	return rewriteRefs(text, (ref) => {
		if (ref.name !== "vars" || ref.path[0] !== from) return undefined;
		const at = ref.raw.indexOf("vars") + "vars.".length;
		return ref.raw.slice(0, at) + to + ref.raw.slice(at + from.length);
	});
}

function renameInRule(
	text: string,
	from: string,
	to: string,
	also: readonly string[] = [],
): string {
	if (also.includes(from) || also.includes(to)) return text;
	return rewriteRuleNames(text, (name) => (name === from ? to : undefined));
}

export function renameInFlow(flow: Flow, from: string, to: string): Flow {
	return rewriteFlowTexts(flow, (text, field) =>
		field.kind === "rule"
			? renameInRule(text, from, to, field.also)
			: renameRefs(text, from, to),
	);
}

export function renameVarInRule(
	text: string,
	from: string,
	to: string,
): string {
	return rewriteRuleVariables(text, (name) => (name === from ? to : undefined));
}

export function renameVariable(flow: Flow, index: number, to: string): Flow {
	const from = flow.variables?.[index]?.name;
	if (from === undefined || from === to) return flow;
	const renamed = rewriteFlowTexts(flow, (text, field) =>
		field.kind === "rule"
			? renameVarInRule(text, from, to)
			: renameVarRefs(text, from, to),
	);
	return {
		...renamed,
		nodes: renamed.nodes.map((node) =>
			node.set === undefined
				? node
				: {
						...node,
						set: node.set.map((write) =>
							write.variable === from ? { ...write, variable: to } : write,
						),
					},
		),
		variables: (renamed.variables ?? []).map((variable, at) =>
			at === index ? { ...variable, name: to } : variable,
		),
	};
}

export function renameInput(flow: Flow, index: number, to: string): Flow {
	const from = flow.inputs[index]?.name;
	if (from === undefined || from === to) return flow;
	const next = renameInFlow(flow, from, to);
	return {
		...next,
		inputs: next.inputs.map((input, at) =>
			at === index ? { ...input, name: to } : input,
		),
	};
}

export function rewriteTemplates(
	node: FlowNode,
	rewrite: (text: string) => string,
): FlowNode {
	return mapNodeTexts(node, (text, field) =>
		field.kind === "rule" ? text : rewrite(text),
	);
}

const FLOW_TEXTS: readonly NodeText[] = [
	{ at: "outputs[].value" },
	{ at: "variables[].initial" },
];

export function rewriteFlowTexts(flow: Flow, rewrite: TextRewrite): Flow {
	const nodes = flow.nodes.map((node) => mapNodeTexts(node, rewrite));
	return mapTexts({ ...flow, nodes }, FLOW_TEXTS, rewrite);
}
