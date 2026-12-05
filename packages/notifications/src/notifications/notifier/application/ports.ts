import type { SevereTurn } from "@nightshift/engine";
import type {
	InAppTarget,
	NotificationMessage,
	PushKind,
	PushTarget,
	SendResult,
} from "../../../channels";
import type {
	Claim,
	Delivery,
	DeliveryChange,
	DeliveryStatus,
	NoticeKind,
} from "../../../deliveries";
import type { NotificationSettings } from "../../settings";
import type { RunRef } from "../domain/facts";
import type { OpenGateRef } from "../domain/gate-tracker";

/** @filledBy engine */
export type RunEvents = {
	openGates(spaceId: string): Promise<OpenGateRef[]>;
	run(spaceId: string, runId: string): Promise<RunRef | null>;
	severeTurn?(spaceId: string, runId: string): Promise<SevereTurn | null>;
};

/** @filledBy auth */
export type Audience = {
	of(spaceId: string): Promise<string[]>;
};

/** @filledBy auth */
export type SpaceList = {
	all(): Promise<string[]>;
};

/** @filledBy auth */
export type MayAnswer = {
	allows(spaceId: string, personId: string): Promise<boolean>;
};

/** @filledBy daemon */
export type SendsFor = {
	sends(spaceId: string): Promise<boolean>;
};

/** @filledBy notifications/notifications */
export type PersonSettings = {
	get(personId: string): Promise<NotificationSettings>;
};

/** @filledBy notifications/notifications */
export type PushTargets = {
	of(personId: string): Promise<PushTarget[]>;
	byIds(ids: readonly string[]): Promise<PushTarget[]>;
	forget(id: string): Promise<void>;
};

/** @filledBy notifications/channels */
export type InApp = {
	send(target: InAppTarget, message: NotificationMessage): Promise<SendResult>;
	withdraw(target: InAppTarget, key: string): Promise<void>;
	runChanged(
		target: InAppTarget,
		run: { spaceId: string; runId: string; progress: boolean },
	): void;
	isActive(personId: string): boolean;
};

/** @filledBy notifications/wire */
export type Pushes = Partial<
	Record<
		PushKind,
		{
			send(
				target: PushTarget,
				message: NotificationMessage,
			): Promise<SendResult>;
			withdraw(target: PushTarget, key: string): Promise<void>;
		}
	>
>;

export type DeliveryLog = {
	claim(
		claim: Claim,
		change: DeliveryChange & { status: DeliveryStatus },
		now: number,
	): Promise<boolean>;
	update(personId: string, key: string, change: DeliveryChange): Promise<void>;
	live(key: string): Promise<Delivery[]>;
	liveOfKind(kind: NoticeKind): Promise<Delivery[]>;
	held(): Promise<Delivery[]>;
	sending(): Promise<Delivery[]>;
	quiet(): Promise<Delivery[]>;
	prune(before: number): Promise<number>;
};
