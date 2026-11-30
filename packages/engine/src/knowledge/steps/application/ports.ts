import type { KnowledgePort, KnowledgeUse } from "@nightshift/agents/knowledge";
import type { SessionContribution } from "@nightshift/agents/types";
import type { KeptNoteItem } from "../domain/kept-notes";

export type KeptNotes = {
	search(
		namespacePrefix: string[],
		options: { limit: number },
	): Promise<KeptNoteItem[]>;
};

/** @filledBy agents */
export type StepBrief = {
	env(folder: string): Record<string, string>;
	session(input: {
		folder: string;
		projectId: string;
		tools: KnowledgePort;
		onUse: (projectId: string, use: KnowledgeUse) => void;
		learnings: boolean;
		notes: readonly { id: string; text: string; trial: boolean }[];
	}): SessionContribution;
};
