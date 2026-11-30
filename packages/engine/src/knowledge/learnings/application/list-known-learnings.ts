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

export type ListKnownLearnings = { projectId: string };

export type KnownLearnings = {
	waiting: string[];
	waitingScopes: LearningScope[];
	kept: KnownKept[];
};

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
		const tried = (await filedNotes(ports, projectId, "trial")).map(
			({ note, scope }) => ({ note: note.text, scope }),
		);
		const unsettled = [...waiting, ...tried];
		return {
			waiting: unsettled.map(({ note, scope }) => knownLine(note, scope)),
			waitingScopes: unsettled.map(({ scope }) => scope),
			kept,
		};
	};
