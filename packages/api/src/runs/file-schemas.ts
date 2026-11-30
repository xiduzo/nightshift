import type { Artifact, RunFiles } from "@nightshift/engine";
import { z } from "zod";

import { exact } from "../output";

export const artifactSchema = exact<Artifact>()(
	z.object({
		id: z.string(),
		stepId: z.string(),
		name: z.string(),
		title: z.string(),
		mediaType: z.string(),
		size: z.number(),
		savedAt: z.number(),
		from: z.literal("answer").optional(),
	}),
);

export const runFilesSchema = exact<RunFiles>()(
	z.object({
		here: z.boolean(),
		files: z.array(
			z.object({
				path: z.string(),
				size: z.number(),
				modifiedAt: z.number(),
			}),
		),
		more: z.boolean(),
		cleanupAt: z.number().nullable(),
		removed: z.object({ at: z.number() }).nullable(),
	}),
);
