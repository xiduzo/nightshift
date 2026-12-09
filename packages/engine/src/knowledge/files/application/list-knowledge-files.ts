import type { FolderChecks } from "../domain/folder-checks";
import { type KnowledgeListing, listedFiles } from "../domain/listing";
import type {
	FolderSync,
	KnowledgeEntries,
	SpaceStatus,
	WaitingNotes,
} from "./ports";

export type ListKnowledgeFilesPorts = {
	sync: FolderSync;
	checks: FolderChecks;
	status: Pick<SpaceStatus, "spaceOf" | "isShared">;
	documents: KnowledgeEntries;
	notes: WaitingNotes;
};

export type ListKnowledgeFiles = { projectId: string };

export const listKnowledgeFiles =
	(ports: ListKnowledgeFilesPorts) =>
	async ({ projectId }: ListKnowledgeFiles): Promise<KnowledgeListing> => {
		ports.checks.start(projectId, () =>
			ports.sync.reconcileUnlessHeld(projectId),
		);
		const spaceId = await ports.status.spaceOf(projectId);
		const document = await ports.documents.open(projectId);
		return {
			files: listedFiles(document.entries()),
			proposed: await ports.notes.count({ projectId }),
			shared: spaceId ? await ports.status.isShared(spaceId) : false,
			learningMode: document.learningMode(),
			reader: document.reader(),
		};
	};
