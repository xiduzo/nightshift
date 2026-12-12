import {
	MEASURED_KINDS,
	NEEDED_YOU_REASONS,
	RUN_END_REASONS,
	RUNGS,
	type RunAgainPreview,
	type RunSummary,
} from "@nightshift/engine";
import { outcomeColorSchema } from "@nightshift/flows";
import { z } from "zod";

import { exact } from "../output";

export const runStatusSchema = z.enum([
	"running",
	"failed",
	"waiting",
	"sleeping",
	"finished",
	"stopped",
	"interrupted",
]);

const runWarningKindSchema = z.enum([
	"cost-unknown",
	"budget",
	"turns",
	"stalled",
	"looping",
	"base-ref",
	"score",
	"device-fallback",
	"shape",
	"report",
	"answer-dropped",
]);

export const runResultSchema = z.enum(["done", "nothing-to-do", "failed"]);

export const runWalkerSchema = z.object({
	id: z.string(),
	name: z.string().nullable(),
	thisDevice: z.boolean(),
});

export const gateDeadlineSchema = z.object({
	at: z.number(),
	choose: z.string(),
});

export const gateChoiceSchema = z.object({
	name: z.string(),
	description: z.string().optional(),
	color: outcomeColorSchema.optional(),
	needsNote: z.literal(true).optional(),
	impact: z.string().optional(),
});

const runTriggerSchema = z.discriminatedUnion("kind", [
	z.object({ kind: z.literal("manual") }),
	z.object({
		kind: z.literal("schedule"),
		scheduleId: z.string(),
		at: z.number(),
	}),
	z.object({
		kind: z.literal("webhook"),
		scheduleId: z.string(),
		at: z.number(),
	}),
]);

export const costFields = {
	costUsd: z.number(),
	costEstimated: z.boolean(),
	costMissing: z.number(),
	costCalls: z.number(),
};

const answeredBySchema = z.enum(["person", "deadline"]).nullable();

export const neededYouReasonSchema = z.enum(NEEDED_YOU_REASONS);

const ladderSchema = z.enum(["work", "choice"]);

const rungBySchema = z.enum(["rule", "model", "agent", "flow", "person"]);

export const runReportGlanceSchema = z.object({
	stepId: z.string(),
	excerpt: z.string(),
	more: z.boolean(),
});

export const sleepSchema = z.object({
	from: z.number(),
	to: z.number().nullable(),
});

const tokenCountsSchema = z.object({
	input: z.number(),
	output: z.number(),
	cacheRead: z.number(),
	cacheWrite: z.number(),
});

export const metricsSchema = z.object({
	wallMs: z.number().nullable(),
	agentMs: z.number(),
	gateWaitMs: z.number(),
	tokens: tokenCountsSchema,
	models: z.record(z.string(), tokenCountsSchema).optional(),
	computer: z
		.object({ wh: z.number(), kind: z.enum(MEASURED_KINDS) })
		.optional(),
	costBasis: z.enum(["billed", "estimated", "unknown"]),
	prUrl: z.string().nullable(),
	knowledge: z
		.object({ searches: z.number(), reads: z.number(), byFile: z.number() })
		.optional(),
	scores: z
		.array(
			z.object({
				score: z.string(),
				value: z.number(),
				label: z.string().nullable(),
				stepId: z.string().nullable(),
				at: z.number(),
				by: answeredBySchema,
			}),
		)
		.optional(),
	ladder: z
		.array(
			z.object({
				ladder: ladderSchema,
				nodeId: z.string(),
				via: z.string().optional(),
				rung: z.enum(RUNGS),
				by: rungBySchema,
				tier: z.string().nullable(),
				landed: z.number(),
				costUsd: z.number(),
				costEstimated: z.boolean(),
				costMissing: z.number(),
				picked: z.number().optional(),
				unsure: z.number().optional(),
			}),
		)
		.optional(),
});

export const runSummarySchema = exact<RunSummary>()(
	z.object({
		id: z.string(),
		projectId: z.string(),
		walker: runWalkerSchema,
		device: runWalkerSchema,
		trigger: runTriggerSchema,
		hour: z
			.object({ country: z.string(), share: z.number(), cleaner: z.boolean() })
			.optional(),
		startedBy: z
			.object({ id: z.string(), name: z.string().nullable() })
			.nullable(),
		flowName: z.string().nullable(),
		title: z.string(),
		worktreePath: z.string(),
		branch: z.string(),
		baseRef: z.string(),
		runFolder: z.boolean().optional(),
		status: runStatusSchema,
		reason: z.string().nullable(),
		endReason: z.enum(RUN_END_REASONS).nullable(),
		result: runResultSchema.nullable(),
		wakeAt: z.number().nullable(),
		signal: z.string().nullable(),
		inputs: z.record(z.string(), z.json()),
		stopAt: z.number().nullable(),
		stopAfterStep: z.boolean(),
		createdAt: z.number(),
		lastActivityAt: z.number(),
		endedAt: z.number().nullable(),
		...costFields,
		warnings: z.array(
			z.object({
				kind: runWarningKindSchema,
				message: z.string(),
				stepId: z.string().nullable(),
				nodeId: z.string().nullable(),
				at: z.number(),
			}),
		),
		subflows: z.array(
			z.object({
				flowName: z.string(),
				status: runStatusSchema,
				...costFields,
				startedAt: z.number(),
				endedAt: z.number().nullable(),
			}),
		),
		gates: z.array(
			z.object({
				openedAt: z.number(),
				closedAt: z.number().nullable(),
				answeredBy: answeredBySchema,
			}),
		),
		neededYou: z.array(
			z.object({
				reason: neededYouReasonSchema,
				at: z.number(),
				planned: z.boolean(),
				nodeId: z.string().optional(),
				question: z.string().optional(),
			}),
		),
		report: runReportGlanceSchema.optional(),
		sleeps: z.array(sleepSchema),
		metrics: metricsSchema,
		test: z
			.object({ pinned: z.array(z.string()), skipped: z.array(z.string()) })
			.optional(),
		keptFrom: z
			.object({
				runId: z.string(),
				endedAt: z.number(),
				steps: z.array(z.string()),
			})
			.optional(),
	}),
);

export const runAgainPreviewSchema = exact<RunAgainPreview>()(
	z.object({
		kept: z.number(),
		resumesAt: z.array(z.string()),
		why: z.string(),
	}),
);
