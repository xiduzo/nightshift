import {
	HELP_AGENTS,
	type SentAnswerCost,
	type ServedAnswerCost,
} from "@nightshift/engine";
import { agentEntryIdSchema } from "@nightshift/flows";
import { z } from "zod";
import { exact } from "../procedure";

export const ANSWER_COSTS_MAX = 500;

const sent = {
	key: z.string().regex(/^[\w-]{8,64}$/),
	spaceId: z.string().min(1),
	projectId: z.string().min(1).max(128).nullable(),
	agent: z.enum(HELP_AGENTS),
	entry: agentEntryIdSchema.nullable(),
	inputTokens: z.number().int().nonnegative(),
	outputTokens: z.number().int().nonnegative(),
	costUsd: z.number().nonnegative().nullable(),
	at: z.number(),
};

const sentSchema = exact<SentAnswerCost>()(z.object(sent));

const servedSchema = exact<ServedAnswerCost>()(
	z.object({
		...sent,
		seq: z.number().int().positive(),
		deviceId: z.string().min(1),
		personId: z.string().min(1),
	}),
);

export const answerCostsInputSchema = z.object({
	rows: z.array(sentSchema).max(ANSWER_COSTS_MAX).default([]),
	cursors: z.record(z.string(), z.number().int().nonnegative()).default({}),
});

export type AnswerCostsBatch = {
	taken: string[];
	rows: ServedAnswerCost[];
	more: boolean;
};

export const answerCostsBatchSchema = exact<AnswerCostsBatch>()(
	z.object({
		taken: z.array(z.string()),
		rows: z.array(servedSchema),
		more: z.boolean(),
	}),
);
