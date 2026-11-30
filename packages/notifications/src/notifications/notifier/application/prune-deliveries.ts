import type { PruneClock } from "../domain/notifier-state";
import type { DeliveryLog } from "./ports";

export type PruneDeliveriesPorts = {
	pruning: PruneClock;
	deliveries: Pick<DeliveryLog, "prune">;
	inboxKeepMs: number;
};

export type PruneDeliveries = { at: number };

export const pruneDeliveries =
	(ports: PruneDeliveriesPorts) =>
	async ({ at }: PruneDeliveries): Promise<void> => {
		if (!ports.pruning.due(at)) return;
		await ports.deliveries.prune(at - ports.inboxKeepMs);
	};
