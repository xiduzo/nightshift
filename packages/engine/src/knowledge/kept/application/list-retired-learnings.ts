import { iso } from "@nightshift/time";
import { noteId } from "../../../contract";
import type { KnowledgeDocuments, SpaceStatus } from "../../sync";
import { type FiledReads, filedNotes } from "../domain/filed";
import type { RetiredLearning } from "../domain/kept";

export type ListRetiredLearningsPorts = {
	status: Pick<SpaceStatus, "spaceOf">;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: FiledReads["archive"];
};

/** The project whose retired notes to list. */
export type ListRetiredLearnings = { projectId: string };

const dayOf = (at: number | null) =>
	at === null ? null : iso(at).slice(0, 10);

/**
 * The notes a person retired in a project (ADR 48), the last retired
 * first, as this computer has them: the Host is not asked. Each has the
 * scope it had, who kept it, who retired it and when, whether a newer
 * note took its place, and its file: what `restoreNote` asks. A note with
 * no line of its retire is last: someone put it in the folder by hand.
 *
 * It checks no role: the `Knowledge` door has no actor yet (E-doors adds it).
 */
export const listRetiredLearnings =
	(ports: ListRetiredLearningsPorts) =>
	async ({ projectId }: ListRetiredLearnings): Promise<RetiredLearning[]> => {
		const filed = await filedNotes(ports, projectId, "retired");
		return filed
			.map(({ file, scope, note }) => ({
				retiredAt: note.retired?.at ?? 0,
				learning: {
					id: noteId(note.text),
					text: note.text,
					scope,
					by: note.by,
					how: note.how,
					day: dayOf(note.at),
					file,
					retiredBy: note.retired?.by ?? null,
					retiredDay: dayOf(note.retired?.at ?? null),
					replaced: note.retired?.replaced ?? false,
				} satisfies RetiredLearning,
			}))
			.sort(
				(a, b) =>
					b.retiredAt - a.retiredAt ||
					a.learning.file.localeCompare(b.learning.file),
			)
			.map(({ learning }) => learning);
	};
