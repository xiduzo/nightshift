import type { Kept, KeptLearning } from "../../kept";
import {
	FACTS_READ,
	lastChanges,
	type NoteLastChange,
	type NoteRecord,
	noteRecords,
	RECORD_DAYS,
	recordOf,
} from "../domain/record";
import { DAY_MS } from "../domain/verdict";
import type { NoteLog } from "./ports";

export type ListKeptNotesPorts = {
	kept: Kept["listKeptLearnings"];
	log: NoteLog;
	now: () => number;
};

export type ListKeptNotes = { projectId: string };

export type KeptNote = KeptLearning &
	Omit<NoteRecord, "given"> & { lastChange: NoteLastChange | null };

export const listKeptNotes =
	(ports: ListKeptNotesPorts) =>
	async ({ projectId }: ListKeptNotes): Promise<KeptNote[]> => {
		const kept = await ports.kept({ projectId });
		if (kept.length === 0) return [];
		const facts = await ports.log.facts(projectId, {
			kinds: ["judged", "changed"],
			limit: FACTS_READ,
		});
		const records = noteRecords(facts, ports.now() - RECORD_DAYS * DAY_MS);
		const changes = lastChanges(facts);
		return kept.map((note) => {
			const { helped, wrong, seenAgain } = recordOf(records, note.id);
			return {
				...note,
				helped,
				wrong,
				seenAgain,
				lastChange: changes.get(note.id) ?? null,
			};
		});
	};
