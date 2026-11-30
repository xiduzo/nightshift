import type { Flow, FlowNode, SuggestionRequest } from "@nightshift/flows";
import type { ProjectFacts } from "./project-facts";

export type TaskInput = {
	request: SuggestionRequest;
	flow: Flow;
	node: FlowNode;
	facts: ProjectFacts | null;
};

export type KindPrompt<Input = TaskInput> = {
	what: string;
	task: (input: Input) => string[];
};

export type FlowKind = "description" | "inputs";

export const json = (value: unknown) =>
	["```json", JSON.stringify(value, null, 2), "```"].join("\n");

export const quoted = (names: readonly string[]) =>
	names.map((name) => `\`${name}\``).join(", ");
