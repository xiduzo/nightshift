import {
	type AgentEntryId,
	agentEntryIdSchema,
	type BuiltinAgentId,
} from "@nightshift/flows";
import { z } from "zod";

export const HELP_AGENTS = [
	"builder",
	"improver",
	"explainer",
	"field-writer",
	"learner",
] as const satisfies readonly BuiltinAgentId[];
export type HelpAgent = (typeof HELP_AGENTS)[number];

export const keptAgentSchema = z.object({
	agent: z.enum(HELP_AGENTS),
	entry: agentEntryIdSchema.nullable(),
});

export type AnswerCost = {
	at: number;
	agent: HelpAgent;
	entry: AgentEntryId | null;
	projectId: string | null;
	spaceId: string;
	personId: string;
	inputTokens: number;
	outputTokens: number;
	costUsd: number | null;
};

export type KeptAnswerCost = AnswerCost & { key: string };

export type SentAnswerCost = {
	key: string;
	spaceId: string;
	projectId: string | null;
	agent: HelpAgent;
	entry: AgentEntryId | null;
	inputTokens: number;
	outputTokens: number;
	costUsd: number | null;
	at: number;
};

export type ServedAnswerCost = SentAnswerCost & {
	seq: number;
	deviceId: string;
	personId: string;
};
