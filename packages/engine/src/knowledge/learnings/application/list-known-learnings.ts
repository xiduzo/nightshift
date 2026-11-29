import { type LearningScope, PROJECT_SCOPE } from "@nightshift/flows";
import { noteId } from "../../../contract";
import { filedNotes } from "../../kept";
import type { KnowledgeDocuments, SpaceStatus } from "../../sync";
import { type ListedReads, listedLearnings } from "../domain/proposed";
import { type KnownKept, knownLine } from "../domain/scope";

export type ListKnownLearningsPorts = {
	status: Pick<SpaceStatus, "spaceOf">;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: ListedReads["archive"];
};

/** The project whose notes to list. */
export type ListKnownLearnings = { projectId: string };

/** The notes a project has, as the look back at a run reads them. */
export type KnownLearnings = {
	/** The notes that wait, newest first, each with its scope in front when that is not the project (`knownLine`). */
	waiting: string[];
	/** The scope of each note that waits, in the order of `waiting`. */
	waitingScopes: LearningScope[];
	/** The notes people kept, each with its id and its scope. */
	kept: KnownKept[];
};

/**
 * The notes the project has, as this computer has them: the waiting
 * ones, and the kept ones with their ids. No Host is asked. The look back
 * at a run reads them, so it does not propose them again, at any scope,
 * and so it can propose a change to a kept note by its id (ADR 48).
 */
export const listKnownLearnings =
	(ports: ListKnownLearningsPorts) =>
	async ({ projectId }: ListKnownLearnings): Promise<KnownLearnings> => {
		const waiting = (
			await listedLearnings(ports, projectId, { onlyHere: true })
		)
			.sort((a, b) => b.proposedAt - a.proposedAt)
			.flatMap((learning) =>
				(learning.notes ?? []).map((note, i) => ({
					note,
					scope: learning.scopes[i] ?? PROJECT_SCOPE,
				})),
			);
		const kept = (await filedNotes(ports, projectId, "accepted")).map(
			({ note, scope }) => ({ id: noteId(note.text), text: note.text, scope }),
		);
		return {
			waiting: waiting.map(({ note, scope }) => knownLine(note, scope)),
			waitingScopes: waiting.map(({ scope }) => scope),
			kept,
		};
	};
