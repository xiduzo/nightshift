import type { Database } from "@nightshift/db";
import { event, run, step } from "@nightshift/db/schema";
import { eq, sql } from "drizzle-orm";
import type { EnginePayloads } from "../events";

export type AdoptedFact = {
	type: "DeviceJoined";
	spaceId: string;
	payload: EnginePayloads["DeviceJoined"];
};

export function adoptWalkerRows(
	db: Database,
	move: {
		from: string;
		to: string;
		lastSeq: number;
		joined: AdoptedFact | null;
	},
) {
	const { from, to, lastSeq, joined } = move;
	return [
		db.update(run).set({ walkerId: to }).where(eq(run.walkerId, from)),
		db.update(run).set({ deviceId: to }).where(eq(run.deviceId, from)),
		db.update(step).set({ deviceId: to }).where(eq(step.deviceId, from)),
		db
			.update(event)
			.set({
				walkerId: to,
				walkerSeq: sql`${event.walkerSeq} + ${lastSeq}`,
			})
			.where(eq(event.walkerId, from)),
		...(joined
			? [
					db.insert(event).values({
						spaceId: joined.spaceId,
						type: joined.type,
						payload: JSON.stringify(joined.payload),
						walkerId: to,
						walkerSeq: lastSeq,
					}),
				]
			: []),
	];
}
