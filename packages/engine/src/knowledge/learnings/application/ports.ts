import type { Actor, KnowledgeUseEvent } from "../../../contract";
import type { TranscriptEntry } from "../../../log";
import type { NoteMoment } from "../../kept";
import type { NoteComparison } from "../domain/evidence";
import type { EndedRun } from "../domain/look-back";
import type { LearnedNote } from "../domain/scope";

export type LearningFolder = {
	has(projectId: string, path: string): Promise<boolean>;
	bytes(projectId: string, path: string): Promise<Uint8Array | null>;
	text(projectId: string, path: string): Promise<string | null>;
	append(
		projectId: string,
		path: string,
		data: string | Uint8Array,
	): Promise<void>;
	write(projectId: string, path: string, text: string): Promise<void>;
	remove(projectId: string, path: string): Promise<void>;
	paths(projectId: string, dir: string): Promise<string[]>;
	backup(projectId: string, dir: string, name: string): Promise<string | null>;
};

/** @filledBy notifications */
export type LearningsNotifications = {
	learningsChanged(spaceId: string, projectId: string): Promise<void>;
};

/** @filledBy engine/wire */
export type RunsToLearnFrom = {
	onLandedFacts(
		listener: (
			facts: readonly { kind: string; spaceId: string; runId: string }[],
		) => void,
	): () => void;
	runHere(runId: string): Promise<{ walkedHere: boolean } | null>;
	space(
		spaceId: string,
		actor: Actor,
	): {
		getRun(runId: string): Promise<EndedRun>;
		listRuns(input: { projectId: string; limit?: number }): Promise<
			{
				id: string;
				flowName: string | null;
				createdAt: number;
				endedAt: number | null;
				test?: unknown;
			}[]
		>;
		stepTranscript(
			runId: string,
			stepId: string,
			signal: AbortSignal,
		): Promise<{ entries: TranscriptEntry[] }>;
	};
	noteKnowledge(runId: string, event: KnowledgeUseEvent): Promise<void>;
};

/** @filledBy daemon */
export type AskLearner = (input: {
	evidence: string;
	spaceId: string;
	projectId: string;
	runId: string;
	signal: AbortSignal;
}) => Promise<LearnedNote[]>;

/** @filledBy engine/dashboard */
export type CompareNotes = (
	actor: Actor,
	request: {
		spaceId: string;
		projectId: string;
		moments: readonly NoteMoment[];
	},
) => Promise<Record<string, readonly NoteComparison[]>>;
