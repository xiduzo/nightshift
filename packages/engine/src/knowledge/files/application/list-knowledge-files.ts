import { type KnowledgeListing, listedFiles } from "../domain/listing";
import type {
	FolderSync,
	KnowledgeEntries,
	SpaceStatus,
	Wait,
	WaitingNotes,
} from "./ports";

export type ListKnowledgeFilesPorts = {
	sync: FolderSync;
	wait: Wait;
	pageWaitMs: number;
	status: Pick<SpaceStatus, "spaceOf" | "isShared">;
	documents: KnowledgeEntries;
	notes: WaitingNotes;
};

export type ListKnowledgeFiles = { projectId: string };

export const listKnowledgeFiles =
	(ports: ListKnowledgeFilesPorts) =>
	async ({ projectId }: ListKnowledgeFiles): Promise<KnowledgeListing> => {
		await Promise.race([
			ports.sync.reconcileUnlessHeld(projectId),
			ports.wait.wait(ports.pageWaitMs),
		]);
		const spaceId = await ports.status.spaceOf(projectId);
		return {
			files: listedFiles((await ports.documents.open(projectId)).entries()),
			proposed: await ports.notes.count({ projectId }),
			shared: spaceId ? await ports.status.isShared(spaceId) : false,
			...(await ports.documents.open(projectId).then((document) => ({
				learnsFromRuns: document.learnsFromRunsOn(),
				reader: document.reader(),
			}))),
		};
	};
