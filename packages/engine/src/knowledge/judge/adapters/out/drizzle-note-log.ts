import type { Database } from "@nightshift/db";
import { knowledgeUseEvents } from "../../../../log";
import type { NoteLog } from "../../application/ports";
import type { NoteFact, NoteFactKind } from "../../domain/record";

const TYPES = {
	given: "KnowledgeNotesGiven",
	judged: "KnowledgeNotesJudged",
	changed: "KnowledgeNoteChanged",
	tidied: "KnowledgeTidied",
} as const satisfies Record<NoteFactKind, string>;

export function drizzleNoteLog(db: Database): NoteLog {
	return {
		async facts(projectId, { kinds, limit, since }) {
			const rows = await knowledgeUseEvents(
				db,
				projectId,
				kinds.map((kind) => TYPES[kind]),
				{ limit, ...(since !== undefined ? { since } : {}) },
			);
			return rows
				.flatMap((row): NoteFact[] => {
					const { at, runId } = row;
					switch (row.type) {
						case "KnowledgeNotesGiven":
							return [
								{
									kind: "given",
									at,
									runId,
									stepId: row.stepId,
									notes: row.payload.notes,
								},
							];
						case "KnowledgeNotesJudged":
							return [
								{
									kind: "judged",
									at,
									runId,
									stepId: row.stepId,
									sessionId: row.sessionId,
									helped: row.payload.helped,
									wrong: row.payload.wrong,
								},
							];
						case "KnowledgeNoteChanged": {
							const { note, change, noteScope, file, reason } = row.payload;
							return [
								{
									kind: "changed",
									at,
									runId,
									note,
									change,
									scope: noteScope,
									file,
									reason: reason ?? null,
								},
							];
						}
						case "KnowledgeTidied":
							return [
								{
									kind: "tidied",
									at,
									corrected: row.payload.restored !== undefined,
								},
							];
						default:
							return [];
					}
				})
				.reverse();
		},
	};
}
