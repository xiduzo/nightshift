import { z } from "zod";
import {
	type Flow,
	flowInputSchema,
	flowSchema,
	flowVariableSchema,
} from "../../flow";
import {
	agentNodeSchema,
	flowNameSchema,
	jsonSchemaSchema,
	labelSchema,
	nameSchema,
	nodeIdSchema,
	option,
	variableWriteSchema,
} from "../../nodes";
import type { FlowIssue } from "../../validate";
import {
	type AgentEntryId,
	agentEntryIdSchema,
	type BuiltinAgentId,
	type BuiltinCheck,
	type BuiltinStatus,
	builtinModelAnswerSchema,
	type EntryMove,
	type EntrySaving,
	entryMoveSchema,
	entryOpening,
	entrySavingSchema,
} from "../builtin";

export const suggestionKinds = [
	"prompt",
	"output",
	"set",
	"outcomes",
	"rules",
	"expression",
	"command",
	"arguments",
	"description",
	"inputs",
] as const;
export const suggestionKindSchema = z.enum(suggestionKinds);
export type SuggestionKind = z.infer<typeof suggestionKindSchema>;

const flowKinds: readonly SuggestionKind[] = ["description", "inputs"];

export function isFlowSuggestion(kind: SuggestionKind): boolean {
	return flowKinds.includes(kind);
}

export const textRangeSchema = z.object({
	start: z.number().int().min(0),
	end: z.number().int().min(0),
});
export type TextRange = z.infer<typeof textRangeSchema>;

const agentFields = agentNodeSchema.shape;

export const assistantAgentSchema = z.object({
	profile: nameSchema.optional(),
	harness: agentFields.harness,
	model: agentFields.model,
	effort: agentFields.effort,
});
export type AssistantAgent = z.infer<typeof assistantAgentSchema>;

function isCompleteAgent(agent: AssistantAgent): boolean {
	if (agent.profile !== undefined) return true;
	const chosen =
		agent.harness !== undefined ||
		agent.model !== undefined ||
		agent.effort !== undefined;
	return !chosen || (agent.harness !== undefined && agent.model !== undefined);
}

function picksAgentField(agent: AssistantAgent): boolean {
	return (
		agent.profile !== undefined ||
		agent.harness !== undefined ||
		agent.model !== undefined ||
		agent.effort !== undefined
	);
}

const modelAnswerField = { modelAnswer: builtinModelAnswerSchema.optional() };

function oneAnswer(request: AssistantAgent & { modelAnswer?: unknown }) {
	return request.modelAnswer === undefined || !picksAgentField(request);
}

const ONE_ANSWER = {
	message: "Choose an agent or a model, not both.",
	path: ["modelAnswer"],
};

const INCOMPLETE_AGENT = {
	message: "Choose a profile, or a harness and a model.",
	path: ["harness"],
};

const flowInEditor = {
	projectId: z.string().min(1),
	flowName: flowNameSchema,
	flow: flowSchema,
	...assistantAgentSchema.shape,
};

export const suggestionRequestSchema = z
	.object({
		...flowInEditor,
		nodeId: nodeIdSchema.optional(),
		kind: suggestionKindSchema,
		instruction: z.string().max(4000).default(""),
		selection: textRangeSchema.optional(),
		toolSchema: jsonSchemaSchema.optional(),
		...modelAnswerField,
	})
	.refine(isCompleteAgent, INCOMPLETE_AGENT)
	.refine(oneAnswer, ONE_ANSWER);
export type SuggestionRequest = z.infer<typeof suggestionRequestSchema>;

export const explainRequestSchema = z
	.object({
		runId: z.string().min(1),
		...assistantAgentSchema.shape,
		...modelAnswerField,
	})
	.refine(isCompleteAgent, INCOMPLETE_AGENT)
	.refine(oneAnswer, ONE_ANSWER);
export type ExplainRequest = z.infer<typeof explainRequestSchema>;

const suggestedOutcomeSchema = option.extend({
	from: labelSchema.optional(),
});
export type SuggestedOutcome = z.infer<typeof suggestedOutcomeSchema>;

export const suggestionSchema = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("prompt"),
		text: z.string(),
		note: z.string(),
	}),
	z.object({
		kind: z.literal("output"),
		output: jsonSchemaSchema,
		note: z.string(),
	}),
	z.object({
		kind: z.literal("set"),
		set: z.array(variableWriteSchema),
		variables: z.array(flowVariableSchema),
		note: z.string(),
	}),
	z.object({
		kind: z.literal("outcomes"),
		outcomes: z.array(suggestedOutcomeSchema).min(1),
		note: z.string(),
	}),
	z.object({
		kind: z.literal("rules"),
		rules: z.array(z.object({ option: labelSchema, when: z.string() })),
		note: z.string(),
	}),
	z.object({
		kind: z.literal("expression"),
		expression: z.string(),
		note: z.string(),
	}),
	z.object({
		kind: z.literal("command"),
		command: z.string(),
		note: z.string(),
	}),
	z.object({
		kind: z.literal("arguments"),
		arguments: z.record(z.string(), z.string()),
		note: z.string(),
	}),
	z.object({
		kind: z.literal("description"),
		description: z.string(),
		note: z.string(),
	}),
	z.object({
		kind: z.literal("inputs"),
		inputs: z.array(flowInputSchema),
		note: z.string(),
	}),
]);
export type Suggestion = z.infer<typeof suggestionSchema>;

export const chatRequestSchema = z
	.object({
		...flowInEditor,
		message: z.string().min(1).max(20_000).optional(),
		entry: agentEntryIdSchema.optional(),
		saving: entrySavingSchema.optional(),
		move: entryMoveSchema.optional(),
		threadId: z.string().min(1).optional(),
		runId: z.string().min(1).optional(),
	})
	.refine(isCompleteAgent, INCOMPLETE_AGENT)
	.refine((request) => chatMessage(request) !== null, {
		message: "Write a message.",
		path: ["message"],
	});
export type ChatRequest = z.infer<typeof chatRequestSchema>;

export function chatMessage(request: {
	message?: string | undefined;
	entry?: AgentEntryId | undefined;
	saving?: EntrySaving | undefined;
	move?: EntryMove | undefined;
}): string | null {
	if (request.message !== undefined) return request.message;
	if (request.entry === undefined) return null;
	return entryOpening(request.entry, {
		...(request.saving ? { saving: request.saving } : {}),
		...(request.move ? { move: request.move } : {}),
	});
}

export type AssistantUsage = {
	inputTokens: number;
	outputTokens: number;
	costUsd?: number;
};

export type FlowProposal = {
	flow: Flow;
	summary: string;
	issues: FlowIssue[];
};

type CommonEvent =
	| { type: "activity"; text: string }
	| { type: "usage"; usage: AssistantUsage }
	| { type: "error"; message: string }
	| { type: "done" };

export type SuggestionEvent =
	| CommonEvent
	| { type: "suggestion"; suggestion: Suggestion };

export type ChatEvent =
	| CommonEvent
	| { type: "thread"; threadId: string }
	| { type: "text"; delta: string }
	| { type: "proposal"; proposal: FlowProposal };

export type ExplanationEvent = CommonEvent | { type: "answer"; answer: string };

export type AssistantScope = { spaceId: string; personId: string };

export interface AssistantService {
	suggest(
		request: SuggestionRequest,
		signal: AbortSignal,
		scope: AssistantScope,
	): AsyncIterable<SuggestionEvent>;
	chat(
		request: ChatRequest,
		signal: AbortSignal,
		scope: AssistantScope,
	): AsyncIterable<ChatEvent>;
	explain(
		request: ExplainRequest,
		signal: AbortSignal,
		scope: AssistantScope,
	): AsyncIterable<ExplanationEvent>;
	agents(): BuiltinStatus[];
	check(id: BuiltinAgentId, signal: AbortSignal): Promise<BuiltinCheck>;
}
