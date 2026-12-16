import { COST_STEADINESS } from "@nightshift/engine";
import { z } from "zod";

import {
	neededYouReasonSchema,
	runReportGlanceSchema,
	runResultSchema,
	runStatusSchema,
} from "../runs";
import { cleanerCountSchema, spreadSchema } from "./measure-schemas";

export const energyPositionSchema = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("typical") }),
	z.object({
		kind: z.enum(["above", "below"]),
		percent: z.number(),
		marked: z.boolean(),
	}),
]);

const lastFlowRunSchema = z.object({
	runId: z.string(),
	status: runStatusSchema,
	startedAt: z.number(),
	cleaner: z.boolean().nullable(),
	ms: z.number().nullable(),
	costUsd: z.number(),
	energy: z.object({ wh: z.number(), measuredWh: z.number() }).nullable(),
});

export const latestReportSchema = runReportGlanceSchema.extend({
	runId: z.string(),
	endedAt: z.number(),
	result: runResultSchema,
});

const flowLevelSchema = z
	.object({ level: z.enum(["decide", "check", "own"]), since: z.number() })
	.nullable();

const attentionCountSchema = z.object({
	planned: z.number(),
	unplanned: z.number(),
});

const flowSignalSchema = z.object({
	kind: z.enum(["failing", "nothing", "cost", "length", "slow"]),
	severe: z.boolean(),
	since: z.number(),
	runId: z.string(),
	count: z.number().optional(),
	now: z.number().optional(),
	usual: z.object({ low: z.number(), high: z.number() }).optional(),
});

const flowWatchSchema = z.object({
	level: flowLevelSchema,
	attention: attentionCountSchema.extend({
		before: attentionCountSchema,
		causes: z.array(
			z.object({
				reason: neededYouReasonSchema,
				planned: z.boolean(),
				times: z.number(),
				nodeId: z.string().optional(),
				question: z.string().optional(),
			}),
		),
		perWeek: z.array(z.number()),
	}),
	length: spreadSchema.nullable(),
	signals: z.array(flowSignalSchema),
});

export const spaceWatchSchema = z.object({
	perWeek: z.array(z.number()),
	levels: z.object({
		decide: z.number(),
		check: z.number(),
		own: z.number(),
	}),
	watched: z.number(),
	flows: z.array(
		z.object({
			key: z.string(),
			projectId: z.string(),
			flow: z.string(),
			level: flowLevelSchema,
			signals: z.array(flowSignalSchema),
			lastAt: z.number(),
		}),
	),
});

export const flowHealthRowSchema = z.object({
	name: z.string(),
	last: lastFlowRunSchema.nullable(),
	lastRuns: z.array(lastFlowRunSchema),
	runs: z.number(),
	rate: z.number().nullable(),
	cost: spreadSchema.nullable(),
	tokenUse: spreadSchema.nullable(),
	energy: spreadSchema.nullable(),
	energyMeasured: z.boolean(),
	cleaner: cleanerCountSchema.nullable(),
	unfinished: z.object({
		count: z.number(),
		costUsd: z.number(),
		tokens: z.number(),
		wh: z.number().nullable(),
	}),
	unknownCost: z.number(),
	freeRuns: z.number(),
	report: latestReportSchema.optional(),
	watch: flowWatchSchema,
	steady: z.object({
		cost: z.enum(COST_STEADINESS).nullable(),
		time: z.enum(COST_STEADINESS).nullable(),
		energy: z.enum(COST_STEADINESS).nullable(),
	}),
});
