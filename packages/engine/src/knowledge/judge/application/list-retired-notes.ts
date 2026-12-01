import type { Actor } from "../../../contract";
import type { Kept, RetiredLearning } from "../../kept";
import { FACTS_READ, lastChanges, type NoteLastChange } from "../domain/record";
import type { NoteLog } from "./ports";

export type ListRetiredNotesPorts = {
	retired: Kept["listRetiredLearnings"];
	log: NoteLog;
};

export type ListRetiredNotes = { spaceId: string; projectId: string };

export type RetiredNote = RetiredLearning & {
	lastChange: NoteLastChange | null;
};

export const listRetiredNotes =
	(ports: ListRetiredNotesPorts) =>
	async (actor: Actor, request: ListRetiredNotes): Promise<RetiredNote[]> => {
		const { projectId } = request;
		const retired = await ports.retired(actor, request);
		if (retired.length === 0) return [];
		const changes = lastChanges(
			await ports.log.facts(projectId, {
				kinds: ["changed"],
				limit: FACTS_READ,
			}),
		);
		return retired.map((note) => {
			const last = changes.get(note.id);
			return {
				...note,
				lastChange: last?.change === "retired" ? last : null,
			};
		});
	};
