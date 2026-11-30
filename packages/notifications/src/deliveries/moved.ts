import type { Database } from "@nightshift/db";
import { notificationDelivery } from "@nightshift/db/schema";
import type { MoveRows, RowBatch } from "@nightshift/engine";
import { and, eq, inArray } from "drizzle-orm";
import type { DeliveryStatus } from "./deliveries";

const PENDING: DeliveryStatus[] = ["sending", "held", "quiet"];

export function deliveryMoves(
	db: Database,
	sendsFor: (spaceId: string) => Promise<boolean>,
): MoveRows {
	return async ({ from, to, runIds }) => {
		const ofMoved = and(
			eq(notificationDelivery.spaceId, from),
			inArray(notificationDelivery.runId, [...runIds]),
		);
		const move = db
			.update(notificationDelivery)
			.set({ spaceId: to })
			.where(ofMoved);
		if (await sendsFor(to)) return [move] as unknown as RowBatch;
		return [
			db
				.update(notificationDelivery)
				.set({ status: "dropped", heldFor: "[]", dueAt: null })
				.where(and(ofMoved, inArray(notificationDelivery.status, PENDING))),
			move,
		] as unknown as RowBatch;
	};
}
