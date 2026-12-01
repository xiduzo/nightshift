import type { Access } from "../../../access";
import { type Actor, noteId } from "../../../contract";
import type { KnowledgeDocuments, SpaceStatus } from "../../sync";
import { type FiledReads, filedNotes } from "../domain/filed";
import type { NoteUseLog } from "./ports";

export type ListNoteMomentsPorts = {
	access: Pick<Access, "openSpace">;
	status: Pick<SpaceStatus, "spaceOf">;
	documents: Pick<KnowledgeDocuments, "open">;
	archive: FiledReads["archive"];
	noteUses: Pick<NoteUseLog, "firstRuns">;
};

export type ListNoteMoments = { spaceId: string; projectId: string };

export type NoteMoment = { id: string; text: string; flow: string; at: number };

export const listNoteMoments =
	(ports: ListNoteMomentsPorts) =>
	async (
		actor: Actor,
		{ spaceId, projectId }: ListNoteMoments,
	): Promise<NoteMoment[]> => {
		await ports.access.openSpace(actor, { spaceId });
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
