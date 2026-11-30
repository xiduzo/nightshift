import { type CopyStamp, LOCAL_ONLY_BYTES } from "@nightshift/engine";
import { z } from "zod";

const segment = z.string().regex(/^[\w-]{1,128}$/);

export const archiveRefSchema = z.discriminatedUnion("kind", [
	z.object({
		kind: z.enum(["transcript", "log"]),
		spaceId: segment,
		runId: segment,
		stepId: segment,
	}),
	z.object({ kind: z.literal("checkpoint"), spaceId: segment, runId: segment }),
]);
export type ArchiveRef = z.infer<typeof archiveRefSchema>;

export const copyStampSchema = z.object({
	opening: z.number().int().positive(),
	ended: z.boolean(),
}) satisfies z.ZodType<CopyStamp>;

export const knowledgeRefSchema = z.object({
	spaceId: segment,
	sha256: z.string().regex(/^[0-9a-f]{64}$/),
});
export type KnowledgeRef = z.infer<typeof knowledgeRefSchema>;

export const KNOWLEDGE_CONTENT_MAX = Math.ceil(LOCAL_ONLY_BYTES / 3) * 4;
