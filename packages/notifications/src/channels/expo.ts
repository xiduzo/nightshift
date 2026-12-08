import { createHash } from "node:crypto";
import { now as timeNow } from "@nightshift/time";
import {
	Expo,
	type ExpoClientOptions,
	type ExpoPushMessage,
	type ExpoPushReceiptId,
	type ExpoPushTicket,
} from "expo-server-sdk";
import {
	PUSH_ANDROID_CHANNEL,
	PUSH_CATEGORY,
	type PushData,
	parseNeedsALookKey,
	withdrawData,
} from "../contract";
import type {
	NotificationChannel,
	NotificationMessage,
	SendResult,
} from "./channel";
import { PUSH_DEADLINE_MS, withinDeadline } from "./deadline";
import type { PushTarget } from "./push-target";

export type ExpoClient = Pick<
	Expo,
	| "sendPushNotificationsAsync"
	| "getPushNotificationReceiptsAsync"
	| "chunkPushNotificationReceiptIds"
>;

export type ExpoChannelOptions = {
	accessToken?: string;
	createClient?: (options: Partial<ExpoClientOptions>) => ExpoClient;
	now?: () => number;
	receiptDelayMs?: number;
	receiptMaxAgeMs?: number;
	deadlineMs?: number;
	onError?: (message: string, error: unknown) => void;
};

export type ExpoChannel = NotificationChannel<PushTarget> & {
	checkReceipts(): Promise<void>;
	pendingReceipts(): number;
	stop(): void;
};

const DEFAULT_RECEIPT_DELAY_MS = 15 * 60_000;
const DEFAULT_RECEIPT_MAX_AGE_MS = 24 * 60 * 60_000;

const COLLAPSE_ID_MAX_BYTES = 64;

type Waiting = {
	message: ExpoPushMessage;
	resolve(ticket: ExpoPushTicket): void;
	reject(error: unknown): void;
};

export function collapseIdOf(key: string): string {
	if (Buffer.byteLength(key, "utf8") <= COLLAPSE_ID_MAX_BYTES) return key;
	return createHash("sha256").update(key).digest("base64url");
}

export function expoMessage(
	token: string,
	message: NotificationMessage,
): ExpoPushMessage {
	const data: PushData = {
		kind: message.kind,
		key: message.key,
		spaceId: message.spaceId,
		runId: message.runId,
		stepId: message.stepId,
	};
	const once = {
		to: token,
		title: message.title,
		...(message.body ? { body: message.body } : {}),
		sound: "default",
		threadId: message.key,
		collapseId: collapseIdOf(message.key),
		tag: message.key,
	};
	if (
		message.kind === "run-finished" ||
		message.kind === "run-failed" ||
		message.kind === "device-wait"
	) {
		return {
			...once,
			data,
			categoryId: PUSH_CATEGORY.run,
			channelId: PUSH_ANDROID_CHANNEL.runs,
			priority: "normal",
			interruptionLevel: "active",
		};
	}
	if (message.kind === "flow-needs-a-look") {
		const look = parseNeedsALookKey(message.key);
		return {
			...once,
			data: {
				...data,
				projectId: look?.projectId ?? null,
				flowId: look?.flow ?? null,
			},
			categoryId: PUSH_CATEGORY.run,
			channelId: PUSH_ANDROID_CHANNEL.runs,
			priority: "high",
			interruptionLevel: "time-sensitive",
		};
	}
	if (message.kind === "schedule-missed") {
		return {
			...once,
			data,
			categoryId: PUSH_CATEGORY.open,
			channelId: PUSH_ANDROID_CHANNEL.runs,
			priority: "normal",
			interruptionLevel: "active",
		};
	}
	if (message.kind === "gates-waiting") data.count = message.count;
	const options = message.gate?.lockScreen ? message.gate.options : [];
	if (options.length === 2) data.options = options;
	return {
		...once,
		data,
		categoryId:
			options.length === 2 ? PUSH_CATEGORY.decide : PUSH_CATEGORY.open,
		channelId: PUSH_ANDROID_CHANNEL.gates,
		priority: "high",
		interruptionLevel: "time-sensitive",
	};
}

export function expoWithdrawMessage(
	token: string,
	key: string,
): ExpoPushMessage {
	return {
		to: token,
		data: withdrawData(key),
		contentAvailable: true,
		priority: "normal",
	};
}

export function createExpoChannel(
	options: ExpoChannelOptions = {},
): ExpoChannel {
	const now = options.now ?? timeNow;
	const delay = options.receiptDelayMs ?? DEFAULT_RECEIPT_DELAY_MS;
	const maxAge = options.receiptMaxAgeMs ?? DEFAULT_RECEIPT_MAX_AGE_MS;
	const deadline = options.deadlineMs ?? PUSH_DEADLINE_MS;
	const onError =
		options.onError ??
		((message: string, error: unknown) =>
			console.error(`[notifications] ${message}`, error));
	const client = (options.createClient ?? ((o) => new Expo(o)))(
		options.accessToken ? { accessToken: options.accessToken } : {},
	);
	const pending = new Map<ExpoPushReceiptId, { token: string; at: number }>();
	const lost = new Set<string>();
	let timer: ReturnType<typeof setTimeout> | null = null;
	let stopped = false;
	let waiting: Waiting[] = [];

	function schedule(): void {
		if (stopped || timer || pending.size === 0) return;
		timer = setTimeout(() => {
			timer = null;
			void checkReceipts()
				.catch((error) => onError("Expo push receipts were not read.", error))
				.finally(schedule);
		}, delay);
		timer.unref?.();
	}

	function ticketOf(message: ExpoPushMessage): Promise<ExpoPushTicket> {
		return new Promise((resolve, reject) => {
			waiting.push({ message, resolve, reject });
			if (waiting.length === 1) setTimeout(sendWaiting, 0);
		});
	}

	function sendWaiting(): void {
		const all = waiting;
		waiting = [];
		for (
			let at = 0;
			at < all.length;
			at += Expo.pushNotificationChunkSizeLimit
		) {
			void sendChunk(all.slice(at, at + Expo.pushNotificationChunkSizeLimit));
		}
	}

	async function sendChunk(chunk: Waiting[]): Promise<void> {
		try {
			const tickets = await withinDeadline(
				client.sendPushNotificationsAsync(chunk.map((one) => one.message)),
				deadline,
				"Expo",
			);
			chunk.forEach((one, at) => {
				const ticket = tickets[at];
				if (ticket) one.resolve(ticket);
				else one.reject(new Error("Expo sent no ticket."));
			});
		} catch (error) {
			for (const one of chunk) one.reject(error);
		}
	}

	async function deliver(message: ExpoPushMessage): Promise<boolean> {
		const token = message.to as string;
		const ticket = await ticketOf(message);
		if (ticket.status === "ok") {
			pending.set(ticket.id, { token, at: now() });
			schedule();
			return true;
		}
		if (ticket.details?.error === "DeviceNotRegistered") return false;
		throw new Error(`Expo did not take the push: ${ticket.message}`);
	}

	async function checkReceipts(): Promise<void> {
		const at = now();
		const due = [...pending].filter(([, ticket]) => at - ticket.at >= delay);
		if (due.length === 0) return;
		const ids = due.map(([id]) => id);
		for (const chunk of client.chunkPushNotificationReceiptIds(ids)) {
			let receipts: Awaited<
				ReturnType<ExpoClient["getPushNotificationReceiptsAsync"]>
			>;
			try {
				receipts = await client.getPushNotificationReceiptsAsync(chunk);
			} catch (error) {
				onError("Expo push receipts were not read.", error);
				continue;
			}
			for (const id of chunk) {
				const ticket = pending.get(id);
				if (!ticket) continue;
				const receipt = receipts[id];
				if (!receipt) {
					if (at - ticket.at >= maxAge) pending.delete(id);
					continue;
				}
				pending.delete(id);
				if (receipt.status === "ok") continue;
				if (receipt.details?.error === "DeviceNotRegistered") {
					lost.add(ticket.token);
				} else {
					onError("An Expo push was not delivered.", receipt.message);
				}
			}
		}
	}

	function takeLost(token: string): boolean {
		return lost.delete(token);
	}

	return {
		async send(target, message): Promise<SendResult> {
			if (takeLost(target.endpoint) || !Expo.isExpoPushToken(target.endpoint)) {
				return "gone";
			}
			return (await deliver(expoMessage(target.endpoint, message)))
				? "sent"
				: "gone";
		},

		async withdraw(target, key) {
			if (lost.has(target.endpoint)) return;
			if (!Expo.isExpoPushToken(target.endpoint)) return;
			if (!(await deliver(expoWithdrawMessage(target.endpoint, key)))) {
				lost.add(target.endpoint);
			}
		},

		checkReceipts,
		pendingReceipts: () => pending.size,

		stop() {
			stopped = true;
			if (timer) clearTimeout(timer);
			timer = null;
		},
	};
}
