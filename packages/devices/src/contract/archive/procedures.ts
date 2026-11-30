import type { TranscriptEntry } from "@nightshift/engine";
import { z } from "zod";
import { archive, described, describedStream } from "../procedure";
import { feedStepSchema, transcriptEntrySchema } from "../sync";
import {
	archiveRefSchema,
	copyStampSchema,
	KNOWLEDGE_CONTENT_MAX,
	knowledgeRefSchema,
} from "./archive";

export const archiveProcedures = {
	put: archive
		.route({
			summary:
				"Keeps a file of a run walked elsewhere: a transcript, a command log or checkpoints.",
		})
		.input(
			z.object({
				ref: archiveRefSchema,
				content: z.string(),
				stamp: copyStampSchema.optional(),
			}),
		)
		.output(described(z.void())),
	get: archive
		.route({
			summary: "Reads a file of a run in the archive. Null when there is none.",
		})
		.input(z.object({ ref: archiveRefSchema }))
		.output(described(z.string().nullable())),
	knowledgePut: archive
		.route({
			summary:
				"Keeps the content of a file of a project's knowledge, by its hash.",
		})
		.input(
			knowledgeRefSchema.extend({
				content: z.string().max(KNOWLEDGE_CONTENT_MAX),
			}),
		)
		.output(described(z.void())),
	knowledgeGet: archive
		.route({
			summary:
				"Reads the content of a file of a project's knowledge, by its hash. Null when there is none.",
		})
		.input(knowledgeRefSchema)
		.output(described(z.string().nullable())),
	follow: archive
		.route({
			summary:
				"Streams the transcript of a step: what is saved first, then each new entry.",
		})
		.input(
			z.object({ step: feedStepSchema, afterSeq: z.number().int().min(0) }),
		)
		.output(
			describedStream<typeof transcriptEntrySchema, TranscriptEntry>(
				transcriptEntrySchema,
			),
		),
	tail: archive
		.route({
			summary:
				"Takes the live transcript entries of a step that someone follows.",
		})
		.input(
			z.object({
				step: feedStepSchema,
				entries: z.array(transcriptEntrySchema).max(1_000),
				ended: z.boolean(),
			}),
		)
		.output(described(z.void())),
};
