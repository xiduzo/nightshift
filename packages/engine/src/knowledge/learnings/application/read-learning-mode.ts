import type { LearningMode } from "@nightshift/flows";
import type { KnowledgeDocuments } from "../../sync";

export type ReadLearningModePorts = {
	documents: Pick<KnowledgeDocuments, "open">;
};

export type ReadLearningMode = { projectId: string };

export const readLearningMode =
	(ports: ReadLearningModePorts) =>
	async ({ projectId }: ReadLearningMode): Promise<LearningMode> =>
		(await ports.documents.open(projectId)).learningMode();
