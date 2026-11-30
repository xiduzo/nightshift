import type { KnowledgeUseRow } from "../domain/use";

export type QuestionSetFile = {
	read(projectId: string): Promise<string | null>;
	write(projectId: string, text: string): Promise<void>;
};

export type KnowledgeUseLog = {
	events(
		projectId: string,
		types: readonly KnowledgeUseRow["type"][],
		options: { limit: number; since?: number },
	): Promise<KnowledgeUseRow[]>;
};
