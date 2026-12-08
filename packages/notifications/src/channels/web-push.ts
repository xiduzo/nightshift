import { createHash } from "node:crypto";
import { sendNotification, WebPushError } from "web-push";

import type { PushData } from "../contract";
import type {
	NotificationChannel,
	NotificationMessage,
	SendResult,
} from "./channel";
import { PUSH_DEADLINE_MS, withinDeadline } from "./deadline";
import type { PushTarget } from "./push-target";
import type { VapidKeyStore, VapidKeys } from "./vapid-keys";

type WebPushPayload = {
	type: "show";
	title: string;
	body?: string;
} & Omit<PushData, "options">;

export type WebPushSubscription = {
	endpoint: string;
	keys: { p256dh: string; auth: string };
};

export type WebPushRequest = {
	subscription: WebPushSubscription;
	payload: string;
	vapid: VapidKeys & { subject: string };
	ttlSeconds: number;
	urgency: "very-low" | "low" | "normal" | "high";
	topic: string;
};

export type WebPushSender = (
	request: WebPushRequest,
) => Promise<{ statusCode: number }>;

export function webPushSender(): WebPushSender {
	return async (request) => {
		try {
			const result = await sendNotification(
				request.subscription,
				request.payload,
				{
					vapidDetails: request.vapid,
					TTL: request.ttlSeconds,
					urgency: request.urgency,
					topic: request.topic,
					timeout: PUSH_DEADLINE_MS,
				},
			);
			return { statusCode: result.statusCode };
		} catch (error) {
			if (error instanceof WebPushError) {
				return { statusCode: error.statusCode };
			}
			throw error;
		}
	};
}

export type WebPushChannelOptions = {
	keys: VapidKeyStore;
	subject: string;
	sender?: WebPushSender;
	deadlineMs?: number;
};

const TTL_SECONDS = 24 * 60 * 60;

export function topicOf(key: string): string {
	return createHash("sha256").update(key).digest("base64url").slice(0, 32);
}

function urgencyOf(
	kind: NotificationMessage["kind"],
): WebPushRequest["urgency"] {
	if (
		kind === "gate-opened" ||
		kind === "gates-waiting" ||
		kind === "flow-needs-a-look"
	) {
		return "high";
	}
	if (
		kind === "run-failed" ||
		kind === "device-wait" ||
		kind === "schedule-missed"
	) {
		return "normal";
	}
	return "low";
}

function subscriptionOf(target: PushTarget): WebPushSubscription | null {
	const p256dh = target.keys?.p256dh;
	const auth = target.keys?.auth;
	if (!p256dh || !auth) return null;
	return { endpoint: target.endpoint, keys: { p256dh, auth } };
}

const isGone = (statusCode: number) => statusCode === 404 || statusCode === 410;

export function createWebPushChannel(
	options: WebPushChannelOptions,
): NotificationChannel<PushTarget> {
	const sender = options.sender ?? webPushSender();
	const deadline = options.deadlineMs ?? PUSH_DEADLINE_MS;

	async function deliver(
		subscription: WebPushSubscription,
		payload: WebPushPayload,
		urgency: WebPushRequest["urgency"],
	): Promise<SendResult> {
		const keys = await options.keys.get();
		const { statusCode } = await withinDeadline(
			sender({
				subscription,
				payload: JSON.stringify(payload),
				vapid: { ...keys, subject: options.subject },
				ttlSeconds: TTL_SECONDS,
				urgency,
				topic: topicOf(payload.key),
			}),
			deadline,
			"The push service",
		);
		if (isGone(statusCode)) return "gone";
		if (statusCode < 200 || statusCode >= 300) {
			throw new Error(`The push service answered ${statusCode}.`);
		}
		return "sent";
	}

	return {
		async send(target, message) {
			const subscription = subscriptionOf(target);
			if (!subscription) return "gone";
			return deliver(
				subscription,
				{
					type: "show",
					kind: message.kind,
					key: message.key,
					spaceId: message.spaceId,
					runId: message.runId,
					stepId: message.stepId,
					title: message.title,
					...(message.body ? { body: message.body } : {}),
					count: message.count,
				},
				urgencyOf(message.kind),
			);
		},
		async withdraw() {},
	};
}
