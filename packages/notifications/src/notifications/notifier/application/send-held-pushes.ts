import type { PushTarget } from "../../../channels";
import type { Delivery } from "../../../deliveries";
import { inQuietHours } from "../../settings";
import type { GateTracker } from "../domain/gate-tracker";
import {
	keptNotice,
	type NoticeMessage,
	pushMessageOf,
} from "../domain/message";
import type { SendLanes } from "../domain/notifier-state";
import {
	duePushes,
	seenOnScreen,
	sendToEach,
	sentHeldEntry,
} from "../domain/pushes";
import type {
	DeliveryLog,
	InApp,
	MayAnswer,
	PersonSettings,
	Pushes,
	PushTargets,
} from "./ports";

export type SendHeldPushesPorts = {
	deliveries: Pick<DeliveryLog, "held" | "sending" | "update">;
	inApp: Pick<InApp, "isActive">;
	settings: PersonSettings;
	targets: Pick<PushTargets, "byIds" | "forget">;
	pushes: Pushes;
	gates: Pick<GateTracker, "factsOf">;
	lanes: Pick<SendLanes, "alone">;
	mayAnswer: MayAnswer;
	now(): number;
	onError(message: string, error: unknown): void;
};

export type SendHeldPushes = { at: number };

export const sendHeldPushes =
	(ports: SendHeldPushesPorts) =>
	async ({ at }: SendHeldPushes): Promise<void> => {
		ports.lanes.alone("Held pushes were not sent.", async () => {
			const held = await ports.deliveries.held();
			const sending = await ports.deliveries.sending();
			const due = duePushes(held, sending, at, (personId) =>
				ports.inApp.isActive(personId),
			);
			await Promise.all(due.map((row) => sendHeld(ports, row, at)));
		});
	};

async function sendHeld(
	ports: SendHeldPushesPorts,
	row: Delivery,
	at: number,
): Promise<void> {
	const settings = await ports.settings.get(row.personId);
	if (inQuietHours(settings, at)) {
		await ports.deliveries.update(row.personId, row.key, { status: "quiet" });
		return;
	}
	const seen = seenOnScreen(row.kind, () => ports.inApp.isActive(row.personId));
	const sent = seen
		? []
		: await sendTo(
				ports,
				await ports.targets.byIds(row.heldFor),
				await messageOf(ports, row),
			);
	await ports.deliveries.update(
		row.personId,
		row.key,
		sentHeldEntry(row, sent, at),
	);
}

function messageOf(
	ports: SendHeldPushesPorts,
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
	ports: SendHeldPushesPorts,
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
