import type { KnowledgeDocuments } from "../../sync";

export type ReadLearnsFromRunsPorts = {
	documents: Pick<KnowledgeDocuments, "open">;
};

export type ReadLearnsFromRuns = { projectId: string };

export const readLearnsFromRuns =
	(ports: ReadLearnsFromRunsPorts) =>
	async ({ projectId }: ReadLearnsFromRuns): Promise<boolean> =>
		(await ports.documents.open(projectId)).learnsFromRunsOn();
