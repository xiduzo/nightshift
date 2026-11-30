import { noteOrigin } from "@nightshift/flows";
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

export type ListRetiredLearnings = { projectId: string };

const dayOf = (at: number | null) =>
	at === null ? null : iso(at).slice(0, 10);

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
					origin: noteOrigin(note, file),
					day: dayOf(note.at),
					file,
					retiredBy: note.retired?.by ?? null,
					retiredDay: dayOf(note.retired?.at ?? null),
					replaced: note.retired?.replaced ?? false,
					reason: note.retired?.reason ?? null,
				} satisfies RetiredLearning,
			}))
			.sort(
				(a, b) =>
					b.retiredAt - a.retiredAt ||
					a.learning.file.localeCompare(b.learning.file),
			)
			.map(({ learning }) => learning);
	};
