import type { Database } from "@nightshift/db";
import { now } from "@nightshift/time";
import type { EngineEventType, EventInput, LoggedEvent } from "../log/events";
import {
	appendEventRow,
	type EventWrites,
	parseEventRow,
} from "../log/run-log/append";

export async function appendEvent<T extends EngineEventType>(
	db: Database,
	input: EventInput<T>,
	walkerId: string,
	writes: EventWrites = {},
): Promise<LoggedEvent> {
	return parseEventRow(
		await appendEventRow(db, input, walkerId, now(), writes),
	);
}
