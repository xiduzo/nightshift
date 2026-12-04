import type { Database } from "@nightshift/db";
import { now } from "@nightshift/time";
import type { EngineEventType, EventInput, LoggedEvent } from "../log/events";
import {
	appendEventRow,
	type EventWrites,
	parseEventRow,
} from "../log/run-log/append";
import { factsOf, factsRow, readFlows } from "../log/run-log/list-facts";
import { listFactsOfRuns } from "../read";
import { testRunLog } from "./run-log";

export async function appendEvent<T extends EngineEventType>(
	db: Database,
	input: EventInput<T>,
	walkerId: string,
	writes: EventWrites = {},
): Promise<LoggedEvent> {
	const logged = parseEventRow(
		await appendEventRow(db, input, walkerId, now(), writes),
	);
	const runId = logged.runId;
	if (runId) {
		const state = await testRunLog(db, {
			walkerId,
			dataDir: "/nowhere",
		}).state(runId);
		await factsRow(
			db,
			runId,
			await factsOf(listFactsOfRuns(), state, () => readFlows(db, runId)),
		);
	}
	return logged;
}
