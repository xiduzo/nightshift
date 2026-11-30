import type { GateOption } from "../contract";
import type { NoticeKind } from "../deliveries";
import type { PushKind, PushTarget } from "./push-target";

export type GateFacts = {
	lockScreen: boolean;
	options: GateOption[];
};

export type NotificationMessage = {
	key: string;
	kind: NoticeKind | "gates-waiting";
	spaceId: string | null;
	runId: string | null;
	stepId: string | null;
	title: string;
	body?: string;
	alert: boolean;
	count: number | null;
	gate?: GateFacts;
	toldInApp?: boolean;
	at: number;
};

export type SendResult = "sent" | "gone";

export type InAppTarget = { kind: "in-app"; personId: string };

export interface NotificationChannel<Target> {
	send(target: Target, message: NotificationMessage): Promise<SendResult>;
	withdraw(target: Target, key: string): Promise<void>;
	stop?(): void;
}

export type PushChannels = Partial<
	Record<PushKind, NotificationChannel<PushTarget>>
>;
