import type { LearningMode, ProposedNote } from "@nightshift/flows";
import type { Actor, KnowledgeUseEvent } from "../../../contract";
import type { NoteFact, NoteFactKind } from "../domain/record";
import type { TrialEffect } from "../domain/verdict";

export type NoteLog = {
	facts(
		projectId: string,
		options: { kinds: readonly NoteFactKind[]; limit: number; since?: number },
	): Promise<NoteFact[]>;
};

/** @filledBy engine/knowledge */
export type JudgeFolder = {
	text(projectId: string, path: string): Promise<string | null>;
	append(projectId: string, path: string, text: string): Promise<void>;
	write(projectId: string, path: string, text: string): Promise<void>;
	remove(projectId: string, path: string): Promise<void>;
	paths(projectId: string, dir: string): Promise<string[]>;
	backup(projectId: string, dir: string, name: string): Promise<string | null>;
};

/** @filledBy engine/knowledge */
export type LearnedNotes = {
	mode(request: { projectId: string }): Promise<LearningMode>;
	file(request: {
		projectId: string;
		step: { runId: string; stepId?: string };
		notes: readonly ProposedNote[];
		by: "agents" | "run";
		readOutside: boolean;
	}): Promise<{
		trial: readonly ProposedNote[];
		proposed: readonly ProposedNote[];
		changes: KnowledgeUseEvent["use"][];
	}>;
	propose(request: {
		projectId: string;
		step: { runId: string };
		notes: readonly ProposedNote[];
		by: "run";
	}): Promise<void>;
	count(request: { projectId: string }): Promise<number>;
};

/** @filledBy engine/wire */
export type JudgedRuns = {
	space(
		spaceId: string,
		actor: Actor,
	): {
		getRun(runId: string): Promise<{
			id: string;
			projectId: string;
			flowName: string | null;
			endedAt: number | null;
			test?: unknown;
		}>;
		listRuns(input: { projectId: string; limit?: number }): Promise<
			{
				id: string;
				flowName: string | null;
				createdAt: number;
				endedAt: number | null;
				test?: unknown;
			}[]
		>;
	};
	noteKnowledge(runId: string, event: KnowledgeUseEvent): Promise<void>;
};

/** @filledBy engine/dashboard */
export type CompareTrials = (
	actor: Actor,
	request: {
		spaceId: string;
		projectId: string;
		moments: readonly { id: string; text: string; flow: string; at: number }[];
	},
) => Promise<Record<string, readonly (TrialEffect & { flow: string })[]>>;

/** @filledBy engine/knowledge */
export type SpaceKeeper = {
	keeps(spaceId: string): Promise<boolean>;
};
