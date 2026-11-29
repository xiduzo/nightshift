import { PROJECT_SCOPE } from "@nightshift/flows";
import type { KnowledgeDocuments, SpaceStatus } from "../../sync";
import {
	keptNotes,
	type ListedReads,
	listedLearnings,
} from "../domain/proposed";
import { knownLine } from "../domain/scope";

export type ListKnownLearningsPorts = {
	status: Pick<SpaceStatus, "spaceOf">;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: ListedReads["archive"];
};

/** The project whose notes to list. */
export type ListKnownLearnings = { projectId: string };

/**
 * The notes the project has, as this computer has them: the waiting ones,
 * newest first, then the kept ones, each with its scope in front when that
 * is not the project (`knownLine`). No Host is asked. The look back at a
 * run reads them, so it does not propose them again, at any scope.
 */
export const listKnownLearnings =
	(ports: ListKnownLearningsPorts) =>
	async ({ projectId }: ListKnownLearnings): Promise<string[]> => {
		const waiting = (
			await listedLearnings(ports, projectId, { onlyHere: true })
		)
			.sort((a, b) => b.proposedAt - a.proposedAt)
			.flatMap((learning) =>
				(learning.notes ?? []).map((note, i) =>
					knownLine(note, learning.scopes[i] ?? PROJECT_SCOPE),
				),
			);
		const kept = (await keptNotes(ports, projectId)).map((note) =>
			knownLine(note.text, note.scope),
		);
		return [...waiting, ...kept];
	};
