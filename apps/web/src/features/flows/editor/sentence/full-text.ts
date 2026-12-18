import {
	type FlowNode,
	ruleProblem,
	typedOutput,
	withOutputSchema,
} from "@nightshift/flows";
import type { CodeLanguage } from "@/shared/code";
import { parseSchemaText, schemaText } from "../inspector";

export type FullText = {
	text: string;
	language: CodeLanguage;
	write: (node: FlowNode, text: string) => FlowNode;
	problem?: (text: string) => string | null;
	saved?: (text: string) => string;
	hint?: string;
};

function outputTextOf(node: FlowNode): FullText | null {
	if (typedOutput(node) === null) return null;
	const output = "output" in node ? node.output : undefined;
	return {
		text: schemaText(output),
		language: "json",
		write: (current, text) => {
			const parsed = parseSchemaText(text);
			return "schema" in parsed
				? withOutputSchema(current, parsed.schema)
				: current;
		},
		problem: (text) => {
			const parsed = parseSchemaText(text);
			return "error" in parsed ? parsed.error : null;
		},
		saved: (text) => {
			const parsed = parseSchemaText(text);
			return "schema" in parsed ? schemaText(parsed.schema) : text;
		},
	};
}

type NodeOf<T extends FlowNode["type"]> = Extract<FlowNode, { type: T }>;

function ruleText(
	text: string,
	write: (node: FlowNode, text: string) => FlowNode,
): FullText {
	return {
		text,
		language: "jsonata",
		write,
		problem: (next) => (next.trim() === "" ? null : ruleProblem(next)),
	};
}

function ruleOf(node: NodeOf<"decision">): FullText | null {
	if (node.by !== "rule" || node.options.length === 0) return null;
	const rule = ruleText(node.options[0]?.when ?? "", (current, when) =>
		current.type === "decision"
			? {
					...current,
					options: current.options.map((option, index) =>
						index === 0 ? optional(option, "when", when) : option,
					),
				}
			: current,
	);
	return { ...rule, hint: "The first option whose rule holds wins." };
}

function defaultOf(node: NodeOf<"value">): FullText {
	return {
		text:
			node.default === undefined ? "" : JSON.stringify(node.default, null, 2),
		language: "json",
		hint: "The run takes this value when nobody answers in time.",
		write: (current, text) => {
			if (current.type !== "value") return current;
			if (text.trim() === "") {
				const { default: _gone, ...rest } = current;
				return rest;
			}
			return { ...current, default: JSON.parse(text) };
		},
		problem: (text) => {
			if (text.trim() === "") return null;
			try {
				JSON.parse(text);
				return null;
			} catch (error) {
				return `This is not valid JSON: ${error instanceof Error ? error.message : String(error)}`;
			}
		},
	};
}

function eachOf(node: NodeOf<"call">): FullText | null {
	const each = node.each;
	if (!each) return null;
	const { source } = each;
	return source.kind === "json"
		? {
				text: source.value,
				language: "json",
				write: (current, value) =>
					current.type === "call" && current.each
						? {
								...current,
								each: { ...current.each, source: { kind: "json", value } },
							}
						: current,
			}
		: {
				text: source.command,
				language: "bash",
				write: (current, command) =>
					current.type === "call" && current.each
						? {
								...current,
								each: {
									...current.each,
									source: { kind: "command", command },
								},
							}
						: current,
			};
}

function optional<N extends object, K extends keyof N & string>(
	node: N,
	key: K,
	text: string,
): N {
	if (text !== "") return { ...node, [key]: text };
	const { [key]: _gone, ...rest } = node;
	return rest as N;
}

export function lineCount(text: string): number {
	return text === "" ? 0 : text.split("\n").length;
}

export function fullTextOf(node: FlowNode, key: string): FullText | null {
	switch (key) {
		case "prompt":
			if (
				node.type === "agent" ||
				(node.type === "decision" && node.by !== "person")
			)
				return {
					text: node.prompt,
					language: "markdown",
					write: (current, prompt) =>
						current.type === node.type ? { ...current, prompt } : current,
				};
			if (node.type === "value" && node.by !== "person")
				return {
					text: node.prompt ?? "",
					language: "markdown",
					write: (current, prompt) =>
						current.type === "value" ? { ...current, prompt } : current,
				};
			return null;
		case "command":
			return node.type === "command"
				? {
						text: node.command,
						language: "bash",
						write: (current, command) =>
							current.type === "command" ? { ...current, command } : current,
					}
				: null;
		case "start":
			return node.type === "service"
				? {
						text: node.start,
						language: "bash",
						write: (current, start) =>
							current.type === "service" ? { ...current, start } : current,
					}
				: null;
		case "expression":
			return node.type === "value"
				? ruleText(node.expression ?? "", (current, expression) =>
						current.type === "value" ? { ...current, expression } : current,
					)
				: null;
		case "rule":
			return node.type === "decision" ? ruleOf(node) : null;
		case "default":
			return node.type === "value" ? defaultOf(node) : null;
		case "each":
			return node.type === "call" ? eachOf(node) : null;
		case "value":
			return node.type === "convert"
				? {
						text: node.value,
						language: "text",
						write: (current, value) =>
							current.type === "convert" ? { ...current, value } : current,
					}
				: null;
		case "items":
			return node.type === "since-last-run"
				? {
						text: node.items ?? node.value ?? "",
						language: "text",
						write: (current, items) =>
							current.type === "since-last-run"
								? optional(current, "items", items)
								: current,
					}
				: null;
		case "output":
			return outputTextOf(node);
		default:
			return null;
	}
}
