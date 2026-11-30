import type { KnowledgeDocuments, MeasureNotes } from "./ports";

export type MeasureKnowledgeDocumentsPorts = {
	documents: Pick<KnowledgeDocuments, "sizes">;
	notes?: MeasureNotes;
};

export const measureKnowledgeDocuments =
	(ports: MeasureKnowledgeDocumentsPorts) => async (): Promise<void> => {
		for (const size of await ports.documents.sizes()) {
			ports.notes?.note({ kind: "knowledge-document-measured", ...size });
		}
	};
