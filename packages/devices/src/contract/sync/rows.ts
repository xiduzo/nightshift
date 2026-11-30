import { z } from "zod";

const runRowSchema = z.object({
	id: z.string().min(1),
	spaceId: z.string().min(1),
	projectId: z.string().min(1),
	flowName: z.string().nullable(),
	flow: z.string(),
	bodyFlows: z.string(),
	flowRevision: z.string().nullable(),
	bodyFlowRevisions: z.string(),
	title: z.string(),
	worktreePath: z.string(),
	branch: z.string(),
	baseRef: z.string(),
	walkerId: z.string().min(1),
	startedBy: z.string().nullable(),
	deviceId: z.string().nullable(),
	placements: z.string().nullable(),
	deviceNames: z.string().nullable(),
	fallbacks: z.string().nullable(),
	createdAt: z.number(),
});

const stepRowSchema = z.object({
	id: z.string().min(1),
	spaceId: z.string().min(1),
	runId: z.string().min(1),
	nodeId: z.string(),
	nodeType: z.string(),
	visit: z.number().int(),
	transcriptPath: z.string(),
	deviceId: z.string().nullable(),
	createdAt: z.number(),
});

const sessionRowSchema = z.object({
	id: z.string().min(1),
	spaceId: z.string().min(1),
	runId: z.string().min(1),
	stepId: z.string().min(1),
	harnessSessionId: z.string().nullable(),
	prompt: z.string(),
	createdAt: z.number(),
});

const eventRowSchema = z.object({
	spaceId: z.string().min(1),
	runId: z.string().min(1),
	stepId: z.string().nullable(),
	sessionId: z.string().nullable(),
	type: z.string().min(1),
	payload: z
		.string()
		.describe(
			"The event payload as JSON. Every RunEnded has its endReason, and AnswerQueued and the RunWarned kind answer-dropped exist (version 3). KnowledgeNotesGiven exists, and a session item may name the kept notes a session got and the flow and node of its step (version 4). KnowledgeNotesJudged, KnowledgeNoteChanged and KnowledgeTidied exist, a session item may say what a report said of the notes and what Night Shift did with a note, and the knowledge has notes on trial and a learning mode (version 5).",
		),
	at: z.number(),
	walkerId: z.string().min(1),
	walkerSeq: z.number().int().positive(),
});

export const runRowsSchema = z.object({
	runs: z.array(runRowSchema),
	steps: z.array(stepRowSchema),
	sessions: z.array(sessionRowSchema),
	events: z.array(eventRowSchema),
});
export type RunRows = z.infer<typeof runRowsSchema>;

export const syncCursorsSchema = z.record(
	z.string(),
	z.record(z.string(), z.number().int().nonnegative()),
);
export type SyncCursors = z.infer<typeof syncCursorsSchema>;
