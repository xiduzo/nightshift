import type { Bundles, SendLanes } from "../domain/notifier-state";
import { withdrawFromEach, withdrawnEntry } from "../domain/pushes";
import type {
	Audience,
	DeliveryLog,
	InApp,
	Pushes,
	PushTargets,
} from "./ports";

export type CloseNoticePorts = {
	audience: Audience;
	inApp: Pick<InApp, "withdraw">;
	deliveries: Pick<DeliveryLog, "live" | "update">;
	bundles: Pick<Bundles, "closed">;
	lanes: Pick<SendLanes, "send">;
	targets: Pick<PushTargets, "byIds">;
	pushes: Pushes;
	now(): number;
	onError(message: string, error: unknown): void;
};

export type CloseNotice = { spaceId: string; key: string };

export const closeNotice =
	(ports: CloseNoticePorts) =>
	async ({ spaceId, key }: CloseNotice): Promise<void> => {
		for (const personId of await ports.audience.of(spaceId)) {
			await ports.inApp.withdraw({ kind: "in-app", personId }, key);
		}
		ports.lanes.send(key, "A push was not withdrawn.", async () => {
			const rows = await ports.deliveries.live(key);
			await Promise.all(
				rows.map(async (row) => {
					await withdrawFrom(ports, row.sentTo, key);
					const entry = withdrawnEntry(row, ports.now());
					await ports.deliveries.update(row.personId, key, entry);
				}),
			);
			await Promise.all(
				ports.bundles
					.closed(key)
					.map((bundle) => withdrawFrom(ports, [bundle.targetId], bundle.key)),
			);
		});
	};

async function withdrawFrom(
	ports: CloseNoticePorts,
	ids: string[],
	key: string,
): Promise<void> {
	const targets = await ports.targets.byIds(ids);
	await withdrawFromEach(targets, key, ports.pushes, ports.onError);
}
