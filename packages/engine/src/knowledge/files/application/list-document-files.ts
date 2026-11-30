import { listedFiles } from "../domain/listing";
import type { KnowledgeFile } from "../domain/paths";
import type { KnowledgeEntries } from "./ports";

export type ListDocumentFilesPorts = { documents: KnowledgeEntries };

export type ListDocumentFiles = { projectId: string };

export const listDocumentFiles =
	(ports: ListDocumentFilesPorts) =>
	async ({ projectId }: ListDocumentFiles): Promise<KnowledgeFile[]> =>
		listedFiles((await ports.documents.open(projectId)).entries());
