import { event, project } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { asc, inArray } from "drizzle-orm";
import { inMemoryAccess } from "../../access/adapters/out/in-memory-access";
import { type LoggedEvent, parseEventRow } from "../../log";
import { appendEvent } from "../../testing/append-event";
import { localSpaceId } from "../../testing/test-support";
import { drizzleHeldStartLog } from "./adapters/out/drizzle-held-start-log";
import {
	inMemoryHoldPlace,
	inMemoryRunStarts,
	inMemoryScheduledStarts,
	inMemoryStartHours,
} from "./adapters/out/in-memory-held-ports";
import { inMemoryHostHolds } from "./adapters/out/in-memory-host-holds";
import type { HeldStart } from "./domain/held-start";

export const HERE = "device-here";
export const T0 = 1_796_252_400_000;

export async function heldGround() {
	const db = await migratedDb();
	const spaceId = await localSpaceId(db);
	await db
		.insert(project)
		.values({ id: "p1", spaceId, name: "p1", folder: false });
	const append = {
		append: (input: Parameters<typeof appendEvent>[1]) =>
			appendEvent(db, input, "here"),
	};
	const access = inMemoryAccess();
	let clock = T0;
	let ids = 0;
	const ports = {
		openSpace: access.openSpace,
		log: drizzleHeldStartLog({ db, log: append }),
		hours: inMemoryStartHours(),
		runs: inMemoryRunStarts(),
		scheduled: inMemoryScheduledStarts(),
		place: inMemoryHoldPlace(HERE),
		host: inMemoryHostHolds(),
		now: () => clock,
		newId: () => `hold-${++ids}`,
	};
	return {
		db,
		spaceId,
		ports,
		access,
		append,
		at(next: number) {
			clock = next;
		},
		aHold(holdId: string, fields: Partial<HeldStart> = {}): HeldStart {
			return {
				holdId,
				spaceId,
				projectId: "p1",
				walkerId: HERE,
				input: { projectId: "p1", flowName: "night" },
				startedBy: "person-ada",
				trigger: null,
				at: T0,
				startAt: T0 + 3_600_000,
				latest: T0 + 3 * 3_600_000,
				share: 55,
				...fields,
			};
		},
		async ends(): Promise<LoggedEvent[]> {
			const rows = await db
				.select()
				.from(event)
				.where(inArray(event.type, ["HeldStartEnded"]))
				.orderBy(asc(event.seq));
			return rows.map(parseEventRow);
		},
	};
}
