import {
	AGENT_ENTRIES,
	type AgentNode,
	argumentChanges,
	type DecisionNode,
	type FlowNode,
	inputChanges,
	newVariables,
	outcomeChanges,
	ruleChanges,
	type Suggestion,
	type SuggestionKind,
	suggestedCommandOf,
	type TextRange,
	type ToolNode,
	type ValueNode,
	writeChanges,
} from "@nightshift/flows";
import {
	type KeyboardEvent,
	type ReactNode,
	type RefObject,
	useState,
} from "react";
import { AgentButton, useBuiltinAgent } from "@/shared/agent-button";
import { type FlowAssistant, useFlowAssistant } from "./flow-assistant";
import {
	ArgumentsPreview,
	InputsPreview,
	OutcomesPreview,
	OutputPreview,
	PromptPreview,
	RulesPreview,
	SetPreview,
	TextPreview,
} from "./previews";
import { SuggestPopover } from "./suggest-popover";

export function isSuggestKey(event: KeyboardEvent): boolean {
	return (
		(event.metaKey || event.ctrlKey) &&
		!event.altKey &&
		!event.shiftKey &&
		event.key.toLowerCase() === "i"
	);
}

export type PromptTarget = { base: string; selection?: TextRange };

export function selectionOf(
	field: HTMLTextAreaElement | HTMLInputElement | null,
): TextRange | undefined {
	if (!field) return undefined;
	const { selectionStart: start, selectionEnd: end } = field;
	return start !== null && end !== null && start !== end
		? { start, end }
		: undefined;
}

function suggestButton(field: string, title?: string) {
	return <AgentButton entry="field.suggest" field={field} title={title} />;
}

export function useCannotSuggest(): boolean {
	return Boolean(
		useBuiltinAgent(AGENT_ENTRIES["field.suggest"].agent)?.problem,
	);
}

type HelperCopy = {
	field: string;
	title: string;
	description: string;
	picks: readonly string[];
	placeholder: string;
};

function FieldSuggest({
	kind,
	nodeId,
	toolSchema,
	copy,
	preview,
}: {
	kind: SuggestionKind;
	nodeId?: string;
	toolSchema?: Record<string, unknown>;
	copy: HelperCopy;
	preview: (suggestion: Suggestion, assistant: FlowAssistant) => ReactNode;
}) {
	const assistant = useFlowAssistant();
	const [open, setOpen] = useState(false);
	const cannotAnswer = useCannotSuggest();
	if (!assistant) return null;
	if (cannotAnswer) return suggestButton(copy.field);
	return (
		<SuggestPopover
			assistant={assistant}
			kind={kind}
			nodeId={nodeId}
			toolSchema={toolSchema}
			open={open}
			onOpenChange={setOpen}
			trigger={suggestButton(copy.field)}
			title={copy.title}
			description={copy.description}
			picks={copy.picks}
			placeholder={copy.placeholder}
			renderPreview={(suggestion) => preview(suggestion, assistant)}
		/>
	);
}

export function PromptSuggest({
	nodeId,
	value,
	target,
	onOpen,
	onClose,
	field,
}: {
	nodeId: string;
	value: string;
	target: PromptTarget | null;
	onOpen: () => void;
	onClose: () => void;
	field: RefObject<HTMLElement | null>;
}) {
	const assistant = useFlowAssistant();
	const cannotAnswer = useCannotSuggest();
	if (!assistant) return null;
	const selection = target?.selection;
	const base = target?.base ?? value;
	const node = assistant.flow.nodes.find((n) => n.id === nodeId);
	const question = node?.type === "decision" && node.by === "person";
	const button = suggestButton(
		question ? "question" : "prompt",
		"Also ⌘I or Ctrl+I in the field",
	);
	if (cannotAnswer)
		return <div className="flex items-center gap-2">{button}</div>;
	return (
		<div className="flex items-center gap-2">
			<SuggestPopover
				assistant={assistant}
				kind="prompt"
				nodeId={nodeId}
				open={target !== null}
				onOpenChange={(open) => (open ? onOpen() : onClose())}
				finalFocus={field}
				trigger={button}
				title={
					selection
						? "Rewrite the selected part"
						: question
							? "Suggest a question"
							: "Suggest a prompt"
				}
				description={
					selection
						? "The agent rewrites only this part. It uses the inputs, nodes and variables that the part needs."
						: "The agent knows the inputs, nodes and variables of the flow. To rewrite only a part, select it first."
				}
				picks={
					selection
						? ["Make it clearer", "Make it shorter", "Use the inputs it needs"]
						: [
								question ? "Write the question" : "Write the prompt",
								"Use the inputs it needs",
								"Make it shorter",
							]
				}
				placeholder="What should it do? For example: ask for the sources too."
				selection={selection}
				blocked={() =>
					value === base
						? null
						: "The prompt changed after you asked. Try again to use the new text."
				}
				renderPreview={(suggestion) =>
					suggestion.kind === "prompt" ? (
						<PromptPreview
							before={
								selection ? base.slice(selection.start, selection.end) : base
							}
							after={suggestion.text}
							part={selection !== undefined}
						/>
					) : null
				}
			/>
		</div>
	);
}

export function OutputSuggest({
	nodeId,
	output,
}: {
	nodeId: string;
	output: Record<string, unknown> | undefined;
}) {
	return (
		<FieldSuggest
			kind="output"
			nodeId={nodeId}
			copy={{
				field: "fields",
				title: "Suggest output fields",
				description:
					"The agent proposes the data fields from the prompt and from what later nodes read.",
				picks: [
					"Fields the prompt asks for",
					"What later nodes read",
					"Keep it small",
				],
				placeholder:
					"What should the data hold? For example: a title and a list of tasks.",
			}}
			preview={(suggestion) =>
				suggestion.kind === "output" ? (
					<OutputPreview before={output} after={suggestion.output} />
				) : null
			}
		/>
	);
}

export function SetSuggest({ node }: { node: FlowNode }) {
	return (
		<FieldSuggest
			kind="set"
			nodeId={node.id}
			copy={{
				field: "variables",
				title: "Suggest variables",
				description:
					"The agent proposes the variables that this node sets. Apply adds the new ones to the flow.",
				picks: [
					"Keep what later nodes need",
					"Count the tries",
					"Save the outcome",
				],
				placeholder:
					"What should the flow remember? For example: the links it already reported.",
			}}
			preview={(suggestion, assistant) =>
				suggestion.kind === "set" ? (
					<SetPreview
						writes={writeChanges(node.set ?? [], suggestion.set)}
						variables={newVariables(assistant.flow, suggestion.variables)}
					/>
				) : null
			}
		/>
	);
}

export function OutcomesSuggest({ node }: { node: AgentNode | DecisionNode }) {
	const decision = node.type === "decision";
	const noun = decision ? "option" : "outcome";
	return (
		<FieldSuggest
			kind="outcomes"
			nodeId={node.id}
			copy={
				decision
					? {
							field: "options",
							title: "Suggest options",
							description:
								"The agent proposes the options from the question and from where the flow goes next. A renamed option keeps its edges.",
							picks: ["Fit the next steps", "Yes or no", "Add a way to stop"],
							placeholder:
								"What can be picked? For example: send, edit first, or skip.",
						}
					: {
							field: "outcomes",
							title: "Suggest outcomes",
							description:
								"The agent proposes outcomes from this node's prompt and from where the flow goes next. A renamed outcome keeps its edges.",
							picks: [
								"Fit the next steps",
								"Approved or changes requested",
								"Keep pass and fail",
							],
							placeholder:
								"How can this step end? For example: found, nothing new, or needs a person.",
						}
			}
			preview={(suggestion, assistant) =>
				suggestion.kind === "outcomes" ? (
					<OutcomesPreview
						noun={noun}
						{...outcomeChanges(assistant.flow, node.id, suggestion.outcomes)}
					/>
				) : null
			}
		/>
	);
}

export function RulesSuggest({ node }: { node: DecisionNode }) {
	return (
		<FieldSuggest
			kind="rules"
			nodeId={node.id}
			copy={{
				field: "rules",
				title: "Suggest rules",
				description:
					"The agent writes a rule for each option from the values of earlier nodes. The last option stays the default.",
				picks: [
					"Pass when the tests pass",
					"Use the outcome before",
					"Check the data fields",
				],
				placeholder:
					"When should each option win? For example: report when the price is below 100.",
			}}
			preview={(suggestion, assistant) =>
				suggestion.kind === "rules" ? (
					<RulesPreview
						rows={ruleChanges(assistant.flow, node.id, suggestion.rules)}
					/>
				) : null
			}
		/>
	);
}

export function ExpressionSuggest({ node }: { node: ValueNode }) {
	return (
		<FieldSuggest
			kind="expression"
			nodeId={node.id}
			copy={{
				field: "expression",
				title: "Suggest an expression",
				description:
					"The agent writes an expression from earlier values. Its result fits the output data of this node.",
				picks: [
					"Fit the output data",
					"Take fields from the step before",
					"Filter a list",
				],
				placeholder:
					"What should the value hold? For example: only the small tasks of the plan.",
			}}
			preview={(suggestion) =>
				suggestion.kind === "expression" ? (
					<TextPreview
						label="The expression becomes"
						before={node.expression ?? ""}
						after={suggestion.expression}
					/>
				) : null
			}
		/>
	);
}

export function CommandSuggest({ node }: { node: FlowNode }) {
	return (
		<FieldSuggest
			kind="command"
			nodeId={node.id}
			copy={
				node.type === "call"
					? {
							field: "command",
							title: "Suggest a list command",
							description:
								"The agent reads the project and proposes a command that lists the items. The flow runs once for each item.",
							picks: [
								"Open issues with a label",
								"Rows of a CSV file",
								"Tasks in a checklist file",
							],
							placeholder:
								"Which items should run? For example: the files in a folder.",
						}
					: node.type === "wait"
						? {
								field: "command",
								title: "Suggest a command",
								description:
									"The agent reads the project and proposes a command that passes when the wait is over.",
								picks: [
									"Wait for the checks to pass",
									"Wait for a deploy",
									"Wait for a file",
								],
								placeholder:
									"What do you wait for? For example: the website to answer again.",
							}
						: {
								field: "command",
								title: "Suggest a command",
								description:
									"The agent reads the project's scripts and proposes a command for this step.",
								picks: [
									"Run the tests",
									"Download a file",
									"Build the project",
								],
								placeholder:
									"What should it run? For example: download the newest price list.",
							}
			}
			preview={(suggestion) =>
				suggestion.kind === "command" ? (
					<TextPreview
						label="The command becomes"
						before={suggestedCommandOf(node) ?? ""}
						after={suggestion.command}
					/>
				) : null
			}
		/>
	);
}

export function ArgumentsSuggest({
	node,
	toolSchema,
}: {
	node: ToolNode;
	toolSchema: Record<string, unknown> | null;
}) {
	return (
		<FieldSuggest
			kind="arguments"
			nodeId={node.id}
			toolSchema={toolSchema ?? undefined}
			copy={{
				field: "arguments",
				title: "Suggest arguments",
				description:
					"The agent writes the arguments of the tool from the flow inputs and earlier steps.",
				picks: [
					"Fill the required ones",
					"Use the inputs",
					"Use the step before",
				],
				placeholder:
					"What should the call send? For example: the title from the plan.",
			}}
			preview={(suggestion) =>
				suggestion.kind === "arguments" ? (
					<ArgumentsPreview
						rows={argumentChanges(node, suggestion.arguments)}
					/>
				) : null
			}
		/>
	);
}

export function DescriptionSuggest({ before }: { before: string }) {
	return (
		<FieldSuggest
			kind="description"
			copy={{
				field: "description",
				title: "Suggest a description",
				description:
					"The agent describes what this flow does from its steps, in one or two lines.",
				picks: [
					"Say what it makes",
					"Keep it to one line",
					"Say what it needs",
				],
				placeholder:
					"What should it say? For example: who runs this flow and when.",
			}}
			preview={(suggestion) =>
				suggestion.kind === "description" ? (
					<TextPreview
						label="The description becomes"
						before={before}
						after={suggestion.description}
					/>
				) : null
			}
		/>
	);
}

export function InputsSuggest() {
	return (
		<FieldSuggest
			kind="inputs"
			copy={{
				field: "inputs",
				title: "Suggest inputs",
				description:
					"The agent proposes the values you give when you start a run. It keeps the ones the steps use.",
				picks: [
					"Add what the steps read",
					"Describe each input",
					"Mark the required ones",
				],
				placeholder:
					"What should a run ask for? For example: a topic and a date.",
			}}
			preview={(suggestion, assistant) =>
				suggestion.kind === "inputs" ? (
					<InputsPreview
						rows={inputChanges(assistant.flow, suggestion.inputs)}
					/>
				) : null
			}
		/>
	);
}
