import type { PushTarget } from "../../../channels";
import { waitingKey } from "../../../contract";
import type { Delivery } from "../../../deliveries";
import { inQuietHours } from "../../settings";
import type { GateTracker } from "../domain/gate-tracker";
import {
	gatesWaitingMessage,
	keptNotice,
	type NoticeMessage,
	pushMessageOf,
} from "../domain/message";
import type { Bundles, SendLanes } from "../domain/notifier-state";
import {
	byPerson,
	heldTargetIds,
	quietEnd,
	quietEndEntry,
	sendToEach,
} from "../domain/pushes";
import type {
	DeliveryLog,
	MayAnswer,
	PersonSettings,
	Pushes,
	PushTargets,
} from "./ports";

export type EndQuietHoursPorts = {
	deliveries: Pick<DeliveryLog, "quiet" | "update">;
	settings: PersonSettings;
	targets: Pick<PushTargets, "byIds" | "forget">;
	bundles: Pick<Bundles, "add">;
	lanes: Pick<SendLanes, "alone">;
	pushes: Pushes;
	gates: Pick<GateTracker, "factsOf">;
	mayAnswer: MayAnswer;
	now(): number;
	onError(message: string, error: unknown): void;
};

export type EndQuietHours = { at: number };

export const endQuietHours =
	(ports: EndQuietHoursPorts) =>
	async ({ at }: EndQuietHours): Promise<void> => {
		ports.lanes.alone(
			"Pushes held for quiet hours were not sent.",
			async () => {
				const people = byPerson(await ports.deliveries.quiet());
				await Promise.all(
					[...people].map(([personId, rows]) =>
						endFor(ports, personId, rows, at),
					),
				);
			},
		);
	};

async function endFor(
	ports: EndQuietHoursPorts,
	personId: string,
	rows: Delivery[],
	at: number,
): Promise<void> {
	const settings = await ports.settings.get(personId);
	if (inQuietHours(settings, at)) return;
	const { gates, stillWait, dropped } = quietEnd(rows);
	for (const row of dropped) {
		await ports.deliveries.update(personId, row.key, {
			status: "dropped",
			heldFor: [],
		});
	}
	const targets = (await ports.targets.byIds(heldTargetIds(gates))).filter(
		(target) => settings.screens[target.kind],
	);
	const sentTo = new Map<string, string[]>();
	for (const target of targets) {
		const waiting = gates.filter((row) => row.heldFor.includes(target.id));
		const [one] = waiting;
		if (waiting.length === 1 && one) {
			const sent = await sendTo(ports, [target], await messageOf(ports, one));
			sentTo.set(one.key, [...(sentTo.get(one.key) ?? []), ...sent]);
		} else if (waiting.length > 1) {
			const key = waitingKey(at);
			const sent = await sendTo(
				ports,
				[target],
				gatesWaitingMessage(key, waiting.length, at),
			);
			for (const row of waiting) {
				sentTo.set(row.key, [...(sentTo.get(row.key) ?? []), ...sent]);
			}
			if (sent.length > 0) {
				ports.bundles.add({
					targetId: target.id,
					key,
					gates: new Set(waiting.map((row) => row.key)),
				});
			}
		}
	}
	for (const row of stillWait) {
		const reach = (await ports.targets.byIds(row.heldFor)).filter(
			(target) => settings.screens[target.kind],
		);
		sentTo.set(
			row.key,
			await sendTo(ports, reach, await messageOf(ports, row)),
		);
	}
	for (const row of [...gates, ...stillWait]) {
		const sent = sentTo.get(row.key) ?? [];
		await ports.deliveries.update(personId, row.key, quietEndEntry(sent, at));
	}
}

function messageOf(
	ports: EndQuietHoursPorts,
	row: Delivery,
): Promise<NoticeMessage> {
	return pushMessageOf(
		keptNotice(row),
		ports.now(),
		(spaceId, key) => ports.gates.factsOf(spaceId, key),
		(spaceId, personId) => ports.mayAnswer.allows(spaceId, personId),
	);
}

function sendTo(
	ports: EndQuietHoursPorts,
	targets: PushTarget[],
	message: NoticeMessage,
): Promise<string[]> {
	return sendToEach(
		targets,
		message,
		ports.pushes,
		(id) => ports.targets.forget(id),
		ports.onError,
	);
}
