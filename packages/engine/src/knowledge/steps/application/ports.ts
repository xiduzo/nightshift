import type { KnowledgePort, KnowledgeUse } from "@nightshift/agents/knowledge";
import type { SessionContribution } from "@nightshift/agents/types";
import type { KeptNoteItem } from "../domain/kept-notes";
import type { PickRecord } from "../domain/step-notes";

export type KeptNotes = {
	search(
		namespacePrefix: string[],
		options: { limit: number },
	): Promise<KeptNoteItem[]>;
};

/** @filledBy engine/knowledge */
export type NoteRecords = {
	records(projectId: string): Promise<ReadonlyMap<string, PickRecord>>;
};

/** @filledBy agents */
export type StepBrief = {
	env(folder: string): Record<string, string>;
	session(input: {
		folder: string;
		holds: string;
		projectId: string;
		tools: KnowledgePort;
		onUse: (projectId: string, use: KnowledgeUse) => void;
		learnings: boolean;
		notes: readonly {
			id: string;
			text: string;
			day: string;
			trial: boolean;
		}[];
	}): SessionContribution;
};
