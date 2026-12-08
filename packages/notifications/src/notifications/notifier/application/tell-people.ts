import type { GateUrgency } from "@nightshift/flows";
import type { NotificationMessage, PushTarget } from "../../../channels";
import type { Claim, NoticeKind } from "../../../deliveries";
import {
	inQuietHours,
	type NotificationSettings,
	pushesUrgency,
} from "../../settings";
import type { GateTracker } from "../domain/gate-tracker";
import {
	claimOf,
	type NoticeIds,
	noticeMessage,
	pushMessageOf,
} from "../domain/message";
import type { SendLanes } from "../domain/notifier-state";
import {
	heldTargets,
	pushedEntry,
	reachable,
	sendingClaim,
	sendToEach,
	wants,
} from "../domain/pushes";
import type { NoticeWords } from "../domain/words";
import type {
	Audience,
	DeliveryLog,
	InApp,
	MayAnswer,
	PersonSettings,
	Pushes,
	PushTargets,
	SendsFor,
} from "./ports";

export type TellPeoplePorts = {
	sendsFor: SendsFor;
	audience: Audience;
	settings: PersonSettings;
	inApp: Pick<InApp, "send" | "isActive">;
	targets: Pick<PushTargets, "of" | "forget">;
	pushes: Pushes;
	deliveries: Pick<DeliveryLog, "claim" | "update">;
	gates: Pick<GateTracker, "factsOf">;
	lanes: Pick<SendLanes, "send">;
	mayAnswer: MayAnswer;
	now(): number;
	onError(message: string, error: unknown): void;
};

export type TellPeople = {
	kind: NoticeKind;
	key: string;
	ids: NoticeIds;
	inApp?: boolean;
	people?: readonly string[];
	words?: (settings: NotificationSettings) => NoticeWords;
	urgency?: GateUrgency | undefined;
};

export const tellPeople =
	(ports: TellPeoplePorts) =>
	async (notice: TellPeople): Promise<void> => {
		const { kind, key, ids } = notice;
		const inApp = notice.inApp ?? true;
		const sends = await ports.sendsFor.sends(ids.spaceId);
		const people: Told[] = [];
		for (const personId of notice.people ??
			(await ports.audience.of(ids.spaceId))) {
			const settings = await ports.settings.get(personId);
			const wanted = wants(settings, kind);
			const words = notice.words?.(settings);
			const alert =
				inApp && sends && wanted && !inQuietHours(settings, ports.now());
			if (inApp) {
				await ports.inApp.send(
					{ kind: "in-app", personId },
					noticeMessage(kind, key, ids, alert, ports.now(), words),
				);
			}
			people.push({ personId, settings, wanted, words, alert });
		}
		const sending: Sending[] = [];
		for (const { personId, settings, wanted, words, alert } of people) {
			const pushes =
				wanted &&
				(notice.urgency === undefined ||
					pushesUrgency(settings, notice.urgency));
			if (!pushes) continue;
			const msg = await pushMessageOf(
				{ kind, key, ids, personId, words },
				ports.now(),
				(spaceId, gate) => ports.gates.factsOf(spaceId, gate),
				(spaceId, person) => ports.mayAnswer.allows(spaceId, person),
			);
			const one = await claimPush(
				ports,
				claimOf(personId, key, kind, ids, words),
				settings,
				{ ...msg, toldInApp: alert },
				sends,
			);
			if (one) sending.push(one);
		}
		if (sending.length === 0) return;
		ports.lanes.send(key, "A push did not go out.", async () => {
			await Promise.all(sending.map((one) => deliver(ports, one)));
		});
	};

type Told = {
	personId: string;
	settings: NotificationSettings;
	wanted: boolean;
	words: NoticeWords | undefined;
	alert: boolean;
};

type Sending = {
	claim: Claim;
	msg: NotificationMessage;
	immediate: PushTarget[];
	held: string[];
	at: number;
};

async function claimPush(
	ports: TellPeoplePorts,
	claim: Claim,
	settings: NotificationSettings,
	msg: NotificationMessage,
	sends: boolean,
): Promise<Sending | null> {
	const at = ports.now();
	const targets = reachable(
		(await ports.targets.of(claim.personId)).filter(
			(target) => settings.screens[target.kind] && ports.pushes[target.kind],
		),
		sends,
	);
	if (targets.length === 0) {
		if (sends) await ports.deliveries.claim(claim, { status: "dropped" }, at);
		return null;
	}
	if (inQuietHours(settings, at)) {
		await ports.deliveries.claim(
			claim,
			{ status: "quiet", heldFor: targets.map((t) => t.id) },
			at,
		);
		return null;
	}
	const holding =
		settings.holdMinutes > 0 && ports.inApp.isActive(claim.personId);
	const held = heldTargets(targets, holding);
	const immediate = targets.filter((t) => !held.includes(t));
	const ids = targets.map((t) => t.id);
	const sending = sendingClaim(ids, held.length > 0, at, settings.holdMinutes);
	if (!(await ports.deliveries.claim(claim, sending, at))) return null;
	return { claim, msg, immediate, held: held.map((t) => t.id), at };
}

async function deliver(ports: TellPeoplePorts, one: Sending): Promise<void> {
	const sentTo = await sendToEach(
		one.immediate,
		one.msg,
		ports.pushes,
		(id) => ports.targets.forget(id),
		ports.onError,
	);
	await ports.deliveries.update(
		one.claim.personId,
		one.claim.key,
		pushedEntry(sentTo, one.held, one.at),
	);
}
