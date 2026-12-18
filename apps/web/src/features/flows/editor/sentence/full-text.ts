import type { FlowNode } from "@nightshift/flows";
import type { CodeLanguage } from "@/shared/code";

export type FullText = {
	text: string;
	language: CodeLanguage;
	write: (node: FlowNode, text: string) => FlowNode;
};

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
		default:
			return null;
	}
}
