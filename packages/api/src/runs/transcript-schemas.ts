import { stepEventSchema } from "@nightshift/devices";
import type {
	RunStreamItem,
	StepTranscript,
	TranscriptEntry,
} from "@nightshift/engine";
import { z } from "zod";

import { exact } from "../output";
import { stepSummarySchema } from "./step-schemas";
import { runStatusSchema } from "./summary-schemas";

export const transcriptEntryViewSchema = exact<TranscriptEntry>()(
	z.object({
		seq: z.number(),
		stepId: z.string(),
		sessionId: z.string().nullable(),
		at: z.number(),
		event: stepEventSchema,
	}),
);

export const stepTranscriptSchema = exact<StepTranscript>()(
	z.object({
		entries: z.array(transcriptEntryViewSchema),
		holds: z.enum(["whole", "so-far", "cut"]),
	}),
);

export const runStreamItemSchema = exact<RunStreamItem>()(
	z.discriminatedUnion("kind", [
		z.object({
			kind: z.literal("transcript"),
			entry: transcriptEntryViewSchema,
		}),
		z.object({ kind: z.literal("status"), status: runStatusSchema }),
		z.object({ kind: z.literal("step"), step: stepSummarySchema }),
	]),
);
