import { FACTS_READ, noteRecords, RECORD_DAYS } from "../domain/record";
import { DAY_MS } from "../domain/verdict";
import type { NoteLog } from "./ports";

export type ReadNoteRecordsPorts = { log: NoteLog; now: () => number };

export type ReadNoteRecords = { projectId: string };

export const readNoteRecords =
	(ports: ReadNoteRecordsPorts) =>
	async ({ projectId }: ReadNoteRecords) =>
		noteRecords(
			await ports.log.facts(projectId, {
				kinds: ["given", "judged"],
				since: ports.now() - RECORD_DAYS * DAY_MS,
				limit: FACTS_READ,
			}),
		);
