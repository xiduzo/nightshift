import type { Database } from "@nightshift/db";
import { event } from "@nightshift/db/schema";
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
