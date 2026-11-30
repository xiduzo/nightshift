import type { KnowledgeDocuments, SpaceStatus } from "../../sync";
import { type ListedReads, listedLearnings } from "../domain/proposed";

export type CountWaitingNotesPorts = {
	status: Pick<SpaceStatus, "spaceOf">;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: ListedReads["archive"];
};

export type CountWaitingNotes = { projectId: string };

export const countWaitingNotes =
	(ports: CountWaitingNotesPorts) =>
	async ({ projectId }: CountWaitingNotes): Promise<number> => {
		const learnings = await listedLearnings(ports, projectId, {
			onlyHere: true,
		});
		return learnings.reduce(
			(sum, learning) => sum + (learning.notes?.length ?? 1),
			0,
		);
	};
