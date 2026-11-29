import { noteId } from "../../../contract";
import type { KnowledgeDocuments, SpaceStatus } from "../../sync";
import { type FiledReads, filedNotes } from "../domain/filed";
import type { NoteUseLog } from "./ports";

export type ListNoteMomentsPorts = {
	status: Pick<SpaceStatus, "spaceOf">;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: FiledReads["archive"];
	noteUses: Pick<NoteUseLog, "firstRuns">;
};

/** The project whose kept notes to read. */
export type ListNoteMoments = { projectId: string };

/**
 * The moment a kept note starts to count in a flow (ADR 49): `at` is when
 * the first run of `flow` in which a step got the note started.
 */
export type NoteMoment = { id: string; text: string; flow: string; at: number };

/**
 * For each note people kept in a project and each flow that got it: when
 * the first run of that flow in which a step got the note started, from
 * the log. A retired note has none. A note no run got has none. Nothing
 * stores a moment: the comparison of the runs before and after it
 * (`Dashboard.readNoteEffects`) reads it each time.
 *
 * It checks no role: the `Knowledge` door has no actor yet (E-doors adds it).
 */
export const listNoteMoments =
	(ports: ListNoteMomentsPorts) =>
	async ({ projectId }: ListNoteMoments): Promise<NoteMoment[]> => {
		const filed = await filedNotes(ports, projectId, "accepted");
		if (filed.length === 0) return [];
		const kept = new Map(
			filed.map(({ note }) => [noteId(note.text), note.text]),
		);
		return (await ports.noteUses.firstRuns(projectId)).flatMap((first) => {
			const text = kept.get(first.note);
			return text === undefined
				? []
				: [{ id: first.note, text, flow: first.flow, at: first.at }];
		});
	};
