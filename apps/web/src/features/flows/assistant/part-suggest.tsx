import {
	argumentChanges,
	type FlowNode,
	outcomeChanges,
	ruleChanges,
	type Suggestion,
	type SuggestionKind,
	suggestedCommandOf,
	takesSuggestion,
} from "@nightshift/flows";
import { SparklesIcon } from "lucide-react";
import { type ReactNode, useState } from "react";
import { useCannotSuggest } from "./field-helpers";
import { type FlowAssistant, useFlowAssistant } from "./flow-assistant";
import {
	ArgumentsPreview,
	OutcomesPreview,
	OutputPreview,
	PromptPreview,
	RulesPreview,
	TextPreview,
} from "./previews";
import { SuggestBody } from "./suggest-popover";

const PICKS: Partial<Record<SuggestionKind, readonly string[]>> = {
	prompt: ["Make it clearer", "Make it shorter", "Use the inputs it needs"],
	outcomes: ["Fit the next steps", "Add a way to stop"],
	output: ["Fields the next steps read", "Keep it small"],
	command: ["Make it safer", "Explain less, do more"],
	arguments: ["Fill them from earlier steps"],
	rules: ["Use the outcome before", "Check the data fields"],
	expression: ["Keep only what the next step reads"],
};

function previewOf(
	suggestion: Suggestion,
	node: FlowNode,
	assistant: FlowAssistant,
): ReactNode {
	switch (suggestion.kind) {
		case "prompt":
			return (
				<PromptPreview
					before={"prompt" in node ? (node.prompt ?? "") : ""}
					after={suggestion.text}
					part={false}
				/>
			);
		case "output":
			return (
				<OutputPreview
					before={"output" in node ? node.output : undefined}
					after={suggestion.output}
				/>
			);
		case "outcomes":
			return (
				<OutcomesPreview
					noun={node.type === "decision" ? "option" : "outcome"}
					{...outcomeChanges(assistant.flow, node.id, suggestion.outcomes)}
				/>
			);
		case "rules":
			return (
				<RulesPreview
					rows={ruleChanges(assistant.flow, node.id, suggestion.rules)}
				/>
			);
		case "expression":
			return (
				<TextPreview
					label="The rule becomes"
					before={node.type === "value" ? (node.expression ?? "") : ""}
					after={suggestion.expression}
				/>
			);
		case "command":
			return (
				<TextPreview
					label="The command becomes"
					before={suggestedCommandOf(node) ?? ""}
					after={suggestion.command}
				/>
			);
		case "arguments":
			return node.type === "tool" ? (
				<ArgumentsPreview rows={argumentChanges(node, suggestion.arguments)} />
			) : null;
		default:
			return null;
	}
}

export function PartSuggest({
	node,
	kind,
	about,
}: {
	node: FlowNode;
	kind: SuggestionKind;
	about: string;
}) {
	const assistant = useFlowAssistant();
	const cannotAnswer = useCannotSuggest();
	const [round, setRound] = useState(0);
	if (!assistant || cannotAnswer || !takesSuggestion(node, kind)) return null;
	return (
		<div className="flex flex-col gap-3 rounded-lg border border-dashed bg-muted/30 p-3">
			<span className="flex items-center gap-1.5 text-xs font-medium">
				<SparklesIcon className="size-3.5" aria-hidden="true" />
				Ask the agent
			</span>
			<SuggestBody
				key={round}
				assistant={assistant}
				kind={kind}
				nodeId={node.id}
				label={`Ask about ${about.toLowerCase()}`}
				picks={PICKS[kind] ?? []}
				placeholder={`Ask about ${about.toLowerCase()}…`}
				renderPreview={(suggestion) => previewOf(suggestion, node, assistant)}
				onClose={() => setRound((current) => current + 1)}
			/>
		</div>
	);
}
