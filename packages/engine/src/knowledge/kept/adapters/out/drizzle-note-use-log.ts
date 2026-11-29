import type { Database } from "@nightshift/db";
import { firstRunsWithNotes, knowledgeUseEvents } from "../../../../log";
import type { NoteUseLog } from "../../application/ports";
import type { NoteUse } from "../../domain/doubt";

/**
 * `NoteUseLog` over the event log in the database: the log's own read of
 * a project's knowledge events (`knowledgeUseEvents`), for the events of
 * the kept notes a session got. `wireLearnings` builds it.
 */
export function drizzleNoteUseLog(db: Database): NoteUseLog {
	return {
		firstRuns: (projectId) => firstRunsWithNotes(db, projectId),
		async uses(projectId, options) {
			const rows = await knowledgeUseEvents(
				db,
				projectId,
				["KnowledgeNotesGiven"],
				options,
			);
			return rows.flatMap((row): NoteUse[] => {
				if (row.type !== "KnowledgeNotesGiven") return [];
				const { notes, flow, node } = row.payload;
				return [
					{
						at: row.at,
						step:
							row.runId !== null && row.stepId !== null
								? `${row.runId}:${row.stepId}`
								: null,
						notes,
						...(flow !== undefined && node !== undefined ? { flow, node } : {}),
					},
				];
			});
		},
	};
}
