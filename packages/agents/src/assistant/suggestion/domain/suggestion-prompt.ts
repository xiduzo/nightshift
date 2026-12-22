import {
	type Flow,
	type FlowNode,
	flowAuthoringGuide,
	isFlowSuggestion,
	type SuggestionKind,
	type SuggestionRequest,
} from "@nightshift/flows";
import { commandKind } from "./command-kind";
import { argumentsKind, outputKind, setKind } from "./data-kinds";
import { descriptionKind, inputsKind } from "./flow-kinds";
import { flowJson, scopeList } from "./flow-text";
import { expressionKind, rulesKind } from "./jsonata-kinds";
import type { FlowKind, KindPrompt } from "./kind";
import { outcomesKind } from "./outcomes-kind";
import type { ProjectFacts } from "./project-facts";
import { promptKind } from "./prompt-kind";

const NODE_KINDS: Record<Exclude<SuggestionKind, FlowKind>, KindPrompt> = {
	prompt: promptKind,
	output: outputKind,
	set: setKind,
	outcomes: outcomesKind,
	rules: rulesKind,
	expression: expressionKind,
	command: commandKind,
	arguments: argumentsKind,
};

const FLOW_KINDS: Record<FlowKind, KindPrompt<{ flow: Flow }>> = {
	description: descriptionKind,
	inputs: inputsKind,
};

function kindPrompt(
	request: SuggestionRequest,
	facts: ProjectFacts | null,
): { what: string; task: string[]; node: FlowNode | undefined } {
	const { flow, nodeId, kind } = request;
	if (isFlowSuggestion(kind)) {
		const spec = FLOW_KINDS[kind as FlowKind];
		return { what: spec.what, task: spec.task({ flow }), node: undefined };
	}
	const node = flow.nodes.find((candidate) => candidate.id === nodeId);
	if (!node) throw new Error(`The flow has no node "${nodeId}".`);
	const spec = NODE_KINDS[kind as Exclude<SuggestionKind, FlowKind>];
	return {
		what: spec.what,
		task: spec.task({ request, flow, node, facts }),
		node,
	};
}

export function suggestionPrompt(
	request: SuggestionRequest,
	facts: ProjectFacts | null = null,
): string {
	const { flow } = request;
	const { what, task, node } = kindPrompt(request, facts);
	const instruction = request.instruction.trim();
	return [
		`You help a person build a Night Shift flow in its editor. Suggest ${what} for ${node ? "one node" : "the flow"}. You only suggest: the person sees your suggestion in the field and applies it or not. Change no file in this folder: it is the person's project, and they do not see a change you make there.`,
		"",
		"First, how Night Shift flows work. Your task comes after this guide.",
		"",
		"<flow_guide>",
		flowAuthoringGuide(),
		"</flow_guide>",
		"",
		"Read the project in this folder when it helps you ground the answer: AGENTS.md or CLAUDE.md, the README, the package scripts, the skills (`.claude/skills`, `.agents/skills`), and the code the node works on. The person waits at the field: read what you need, then answer. Do not explore further.",
		"",
		`# The flow "${request.flowName}" (the person's draft)`,
		"",
		"```json",
		flowJson(flow, { canvas: false }),
		"```",
		"",
		...(node
			? [
					`# The node \`${node.id}\` (${node.type})`,
					"",
					"```json",
					flowJson(node, { canvas: false }),
					"```",
					"",
					"# What a template in this node can read",
					"",
					scopeList(flow, node.id),
					"",
				]
			: []),
		"# Your task",
		"",
		...task,
		"",
		'Put a note for the person in `summary`: one or two plain sentences on what you suggest and why, in the language of their instruction. Address them as "you". Do not name tools or files of Night Shift itself.',
		"",
		"# The person's instruction",
		"",
		instruction === ""
			? `None. Make the suggestion that fits this ${node ? "node" : "flow"} best.`
			: instruction,
	].join("\n");
}
