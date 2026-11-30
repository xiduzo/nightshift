import type { Database } from "@nightshift/db";
import { event } from "@nightshift/db/schema";
import { and, asc, eq, sql } from "drizzle-orm";
import type { LoggedEvent } from "../events";
import { parseEventRow } from "../run-log";

export type WorktreeRemoval = Extract<LoggedEvent, { type: "WorktreeRemoved" }>;

export async function worktreeRemovals(
	db: Database,
	projectId: string,
): Promise<WorktreeRemoval[]> {
	const rows = await db
		.select()
		.from(event)
		.where(
			and(
				eq(event.type, "WorktreeRemoved"),
				sql`json_extract(${event.payload}, '$.projectId') = ${projectId}`,
			),
		)
		.orderBy(asc(event.seq));
	return rows.map(parseEventRow) as WorktreeRemoval[];
}
