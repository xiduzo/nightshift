import type {
	AskedQuestion,
	KnowledgeEvaluation,
	KnowledgeFile,
	KnowledgeHit,
	KnowledgeMap,
	KnowledgeMeaningStatus,
	KnowledgeQuestion,
	KnowledgeText,
	KnowledgeUseReport,
	LinkLook,
	WaitingLearning,
} from "@nightshift/engine";
import {
	knowledgeSourceSchema,
	LEARNING_MODES,
	type LearningScope,
	pageReaderSettingSchema,
} from "@nightshift/flows";
import { z } from "zod";

import { exact } from "../output";
import { runStatusSchema } from "../runs";

export const knowledgeFileSchema = exact<KnowledgeFile>()(
	z.object({
		path: z.string(),
		size: z.number(),
		changedAt: z.number(),
		local: z.literal(true).optional(),
	}),
);

const knowledgeSyncSchema = z.object({
	flow: z.string(),
	kits: z.array(z.string()),
	source: knowledgeSourceSchema.nullable(),
	computer: z.object({ name: z.string(), here: z.boolean() }).nullable(),
	schedule: z
		.object({
			cron: z.string(),
			enabled: z.boolean(),
		})
		.nullable(),
	lastRun: z
		.object({ id: z.string(), status: runStatusSchema, at: z.number() })
		.nullable(),
	health: z.enum(["failed", "stale"]).nullable(),
});

export const learningModeSchema = z.enum(LEARNING_MODES);

export const knowledgeSchema = z.object({
	files: z.array(knowledgeFileSchema),
	tooLarge: z.boolean(),
	syncs: z.array(
		knowledgeSyncSchema.extend({
			may: z.object({
				sync: z.boolean(),
				edit: z.boolean(),
				remove: z.boolean(),
				removeFiles: z.boolean(),
			}),
		}),
	),
	proposed: z.number(),
	reviews: z.array(z.string()),
	shared: z.boolean(),
	can: z.object({
		save: z.boolean(),
		remove: z.boolean(),
		startRuns: z.boolean(),
		schedules: z.boolean(),
	}),
	learningMode: learningModeSchema,
	notesPerStep: z.number(),
	reader: pageReaderSettingSchema,
	readerReady: z.boolean(),
});
export type KnowledgePage = z.infer<typeof knowledgeSchema>;

export const learningScopeSchema = exact<LearningScope>()(
	z.discriminatedUnion("kind", [
		z.object({ kind: z.literal("project") }),
		z.object({ kind: z.literal("flow"), flow: z.string().min(1).max(60) }),
		z.object({
			kind: z.literal("node"),
			flow: z.string().min(1).max(60),
			node: z.string().min(1).max(1000),
		}),
	]),
);

const waitingLearningSchema = exact<WaitingLearning>()(
	z.object({
		id: z.string(),
		runId: z.string(),
		stepId: z
			.string()
			.nullable()
			.describe(
				"The step that proposed it. Null: a learning of the whole run.",
			),
		notes: z.array(z.string()),
		scopes: z.array(learningScopeSchema),
		changes: z.array(
			z
				.object({
					kind: z.enum(["replaces", "retires"]),
					id: z.string(),
					note: z.string().nullable(),
				})
				.nullable(),
		),
		waits: z
			.array(
				z
					.enum([
						"outside-text",
						"told-note",
						"project-scope",
						"retires",
						"mode-changed",
					])
					.nullable(),
			)
			.optional(),
		proposedAt: z.number(),
		nearTo: z
			.array(
				z.array(
					z.object({
						id: z.string(),
						note: z.string(),
						kept: z.boolean(),
						similarity: z.number(),
					}),
				),
			)
			.optional(),
	}),
);

const projectLearningSchema = waitingLearningSchema.extend({
	projectId: z.string(),
});

export const listedLearningSchema = projectLearningSchema.extend({
	mayDecide: z.boolean(),
});

const agedSchema = {
	age: z
		.object({
			day: z.string(),
			of: z.enum(["updated", "published", "named", "read", "changed"]),
		})
		.optional(),
	source: z.string().optional(),
};

const knowledgeSpotSchema = z.object({
	section: z.string().nullable(),
	line: z.number(),
	page: z.number().nullable(),
	snippet: z.array(z.object({ text: z.string(), match: z.boolean() })),
	text: z.string(),
});

export const knowledgeHitSchema = exact<KnowledgeHit>()(
	knowledgeSpotSchema.extend({
		...agedSchema,
		path: z.string(),
		title: z.string(),
		score: z.number(),
		found: z.array(z.enum(["words", "meaning"])),
		match: z.enum(["all", "some", "meaning"]),
		words: z.array(z.string()),
		also: z.array(
			knowledgeSpotSchema.extend({
				copy: z
					.object({
						path: z.string(),
						why: z.enum(["older", "shorter", "same"]),
					})
					.optional(),
			}),
		),
	}),
);

export const knowledgeMeaningSchema = exact<KnowledgeMeaningStatus>()(
	z.object({
		state: z.enum([
			"off",
			"turned-off",
			"no-ollama",
			"no-model",
			"downloading",
			"preparing",
			"failed",
			"on",
		]),
		model: z.string().nullable(),
		done: z.number(),
		total: z.number(),
		where: z.string().nullable(),
		percent: z.number().nullable(),
	}),
);

const textSpotSchema = z.object({
	line: z.number(),
	page: z.number().nullable(),
});

const textHeadingSchema = z.object({
	text: z.string(),
	line: z.number(),
	level: z.number(),
});

export const knowledgeTextSchema = exact<KnowledgeText>()(
	z.object({
		...agedSchema,
		path: z.string(),
		title: z.string(),
		text: z.string(),
		size: z.number(),
		truncated: z.boolean(),
		from: textSpotSchema.optional(),
		next: textSpotSchema.optional(),
		section: textHeadingSchema.optional(),
		before: z.array(textHeadingSchema).optional(),
		after: z.array(textHeadingSchema).optional(),
		outline: z.array(textHeadingSchema).optional(),
		tableHead: z.number().optional(),
	}),
);

const useHitSchema = z.object({
	path: z.string(),
	section: z.string().nullable(),
	line: z.number(),
	page: z.number().nullable(),
	found: z.array(z.enum(["words", "meaning"])),
});

const knowledgeQuestionSchema = exact<KnowledgeQuestion>()(
	z.object({
		query: z.string(),
		answers: z.array(z.string()),
		markedAt: z.number(),
		by: z.string().nullable(),
	}),
);

const askedSchema = exact<AskedQuestion>()(
	z.object({
		query: z.string(),
		times: z.number(),
		lastAt: z.number(),
		runId: z.string().nullable(),
		stepId: z.string().nullable(),
		hits: z.array(useHitSchema),
	}),
);

const askedQuestionSchema = askedSchema.extend({
	answers: z.array(z.string()).nullable(),
});

export const knowledgeQuestionsSchema = z.object({
	asked: z.array(askedQuestionSchema),
	set: z.array(knowledgeQuestionSchema),
});

const modeResultSchema = z
	.object({
		found: z.number(),
		recall: z.number(),
		mrr: z.number(),
		allFound: z.number(),
		ndcg: z.number(),
	})
	.nullable();

const rankSchema = z.number().nullable();

export const knowledgeEvaluationSchema = exact<KnowledgeEvaluation>()(
	z.object({
		at: z.number(),
		questions: z.number(),
		k: z.number(),
		minQuestions: z.number(),
		minGainPoints: z.number(),
		meaning: knowledgeMeaningSchema,
		modes: z.object({
			words: modeResultSchema,
			meaning: modeResultSchema,
			both: modeResultSchema,
		}),
		rows: z.array(
			z.object({
				query: z.string(),
				answers: z.array(z.string()),
				ranks: z.object({
					words: rankSchema,
					meaning: rankSchema,
					both: rankSchema,
				}),
			}),
		),
		advice: z.enum(["too-few", "keep", "turn-off", "unavailable"]),
	}),
);

export const knowledgeUseSchema = exact<KnowledgeUseReport>()(
	z.object({
		since: z.number(),
		unusedDays: z.number(),
		runsUsedIt: z.boolean(),
		ways: z.object({
			searches: z.number(),
			reads: z.number(),
			byFile: z.number(),
		}),
		files: z.array(
			z.object({
				path: z.string(),
				found: z.number(),
				read: z.number(),
				lastAt: z.number(),
				lastRunAt: z.number().nullable(),
			}),
		),
		unused: z.array(z.string()),
	}),
);

export const reviewTaskSchema = z.discriminatedUnion("kind", [
	z.object({
		kind: z.literal("source"),
		id: z.string(),
		node: z.null(),
		sync: knowledgeSyncSchema,
	}),
	z.object({
		kind: z.literal("learning"),
		id: z.string(),
		node: z.string(),
		learning: projectLearningSchema,
	}),
	z.object({
		kind: z.literal("question"),
		id: z.string(),
		node: z.string(),
		question: askedSchema,
	}),
	z.object({
		kind: z.literal("unused"),
		id: z.string(),
		node: z.null(),
		files: z.array(knowledgeFileSchema),
	}),
]);

export const knowledgeMapSchema = exact<KnowledgeMap>()(
	z.object({
		nodes: z.array(
			z.object({
				id: z.string(),
				kind: z.enum(["file", "topic", "question", "learning"]),
				label: z.string(),
				path: z.string().nullable(),
				degree: z.number(),
			}),
		),
		edges: z.array(
			z.object({
				id: z.string(),
				source: z.string(),
				target: z.string(),
				kind: z.enum(["mentions", "links", "found", "touches", "close"]),
			}),
		),
		filesLeftOut: z.number(),
		notTopics: z.array(z.string()),
	}),
);

export const linkLookSchema = exact<LinkLook>()(
	z.object({
		url: z.string(),
		kind: z.enum([
			"page",
			"section",
			"feed",
			"file",
			"signin",
			"media",
			"gone",
			"needs-browser",
			"blocked",
			"failed",
		]),
		title: z.string().nullable(),
		section: z
			.object({
				folder: z.string(),
				pages: z.number(),
				from: z.enum(["sitemap", "map", "links"]),
				starts: z.boolean(),
			})
			.nullable(),
		feed: z.string().nullable(),
		items: z
			.object({ count: z.number(), perWeek: z.number().nullable() })
			.nullable(),
		fileType: z.enum(["pdf", "word", "text"]).nullable(),
		reason: z.string().nullable(),
	}),
);
