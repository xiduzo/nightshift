import {
	type FlowNode,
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
				? {
						text: node.expression ?? "",
						language: "text",
						write: (current, expression) =>
							current.type === "value" ? { ...current, expression } : current,
					}
				: null;
		case "output":
			return outputTextOf(node);
		default:
			return null;
	}
}
