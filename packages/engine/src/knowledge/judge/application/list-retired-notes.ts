import type { Kept, RetiredLearning } from "../../kept";
import { FACTS_READ, lastChanges, type NoteLastChange } from "../domain/record";
import type { NoteLog } from "./ports";

export type ListRetiredNotesPorts = {
	retired: Kept["listRetiredLearnings"];
	log: NoteLog;
};

export type ListRetiredNotes = { projectId: string };

export type RetiredNote = RetiredLearning & {
	lastChange: NoteLastChange | null;
};

export const listRetiredNotes =
	(ports: ListRetiredNotesPorts) =>
	async ({ projectId }: ListRetiredNotes): Promise<RetiredNote[]> => {
		const retired = await ports.retired({ projectId });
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
