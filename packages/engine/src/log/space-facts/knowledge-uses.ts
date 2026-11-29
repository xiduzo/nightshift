import type { Database } from "@nightshift/db";
import { event, run } from "@nightshift/db/schema";
import { asDate } from "@nightshift/time";
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import { parseEventRow } from "../run-log";

/**
 * The knowledge events of a project, newest first, at most `limit`: of one
 * run with `runId`. A use
 * through the nightshift MCP server has no run, so only its payload names the
 * project. This reads that payload in SQL, so it stays here with the log's
 * storage.
 */
export function knowledgeUseEvents(
	db: Database,
	projectId: string,
	types: readonly (
		| "KnowledgeSearched"
		| "KnowledgeRead"
		| "KnowledgeNotesGiven"
	)[],
	options: { limit: number; since?: number; runId?: string },
) {
	return db
		.select()
		.from(event)
		.where(
			and(
				inArray(event.type, [...types]),
				sql`json_extract(${event.payload}, '$.projectId') = ${projectId}`,
				options.since === undefined
					? undefined
					: gte(event.at, asDate(options.since)),
				options.runId === undefined
					? undefined
					: eq(event.runId, options.runId),
			),
		)
		.orderBy(desc(event.seq))
		.limit(options.limit)
		.then((rows) => rows.map(parseEventRow));
}

/**
 * When the first run of each flow of a project that got each kept note
 * started (`KnowledgeNotesGiven`): one row for each note and flow. A run
 * counts for its own flow, also when a step of a flow it called got the
 * note. A quick run has no flow and counts for none. This reads the notes
 * of the payload in SQL, so it stays here with the log's storage.
 */
export function firstRunsWithNotes(
	db: Database,
	projectId: string,
): Promise<{ note: string; flow: string; at: number }[]> {
	return db.all<{ note: string; flow: string; at: number }>(sql`
		select given.value as note, ${run.flowName} as flow, min(${run.createdAt}) as at
		from ${event}
		join ${run} on ${run.id} = ${event.runId},
		json_each(${event.payload}, '$.notes') as given
		where ${event.type} = 'KnowledgeNotesGiven'
		and ${run.projectId} = ${projectId}
		and ${run.flowName} is not null
		group by given.value, ${run.flowName}
		order by given.value, ${run.flowName}`);
}
