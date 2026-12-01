import {
	COMMAND_KINDS,
	type FeedStep,
	type RunCommandInput,
	runCommandSchema,
	type TranscriptEntry,
} from "@nightshift/engine";
import { z } from "zod";
import { exact } from "../procedure";
import {
	type RunRows,
	runRowsSchema,
	type SyncCursors,
	syncCursorsSchema,
} from "./rows";
import { stepEventSchema } from "./step-events";

export type RunCommand = RunCommandInput & {
	id: string;
	spaceId: string;
	runId: string;
	walkerId: string;
	personId: string;
	createdAt: number;
};

export type FollowWant = FeedStep & { afterSeq: number };

const id = z.string().regex(/^[\w-]{1,128}$/);
export const feedStepSchema = z.object({
	spaceId: id,
	runId: id,
	stepId: id,
});
export const followWantSchema = feedStepSchema.extend({
	afterSeq: z.number().int().min(0),
});
export const transcriptEntrySchema = exact<TranscriptEntry>()(
	z.object({
		seq: z.number().int().min(1),
		stepId: id,
		sessionId: z.string().nullable(),
		at: z.number(),
		event: stepEventSchema,
	}),
);

export type SyncBatch = {
	rows: RunRows;
	cursors: SyncCursors;
	follows: FollowWant[];
};

const keptCommandSchema = exact<RunCommand>()(
	runCommandSchema({
		id: z.string(),
		spaceId: z.string(),
		runId: z.string(),
		walkerId: z.string(),
		personId: z.string(),
		createdAt: z.number(),
	}),
);

export type CommandBatch = { commands: RunCommand[] };

export const commandBatchSchema = exact<CommandBatch>()(
	z.object({ commands: z.array(keptCommandSchema) }),
);

export type PendingElsewhere = Pick<
	RunCommand,
	"id" | "spaceId" | "runId" | "kind" | "createdAt"
>;

export type PendingBatch = { commands: PendingElsewhere[] };

export const pendingBatchSchema = exact<PendingBatch>()(
	z.object({
		commands: z.array(
			z.object({
				id: z.string(),
				spaceId: z.string(),
				runId: z.string(),
				kind: z.enum(COMMAND_KINDS),
				createdAt: z.number(),
			}),
		),
	}),
);

export const syncBatchSchema = exact<SyncBatch>()(
	z.object({
		rows: runRowsSchema,
		cursors: syncCursorsSchema,
		follows: z.array(followWantSchema),
	}),
);
