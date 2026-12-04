import type { Database } from "@nightshift/db";
import { createRunLog, type RunLogOptions } from "../log/run-log/run-log";
import { listFactsOfRuns } from "../read";

export function testRunLog(
	db: Database,
	options: Omit<RunLogOptions, "facts">,
) {
	return createRunLog(db, { ...options, facts: listFactsOfRuns() });
}
