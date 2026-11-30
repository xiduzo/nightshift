import {
	type RunStreamConnection,
	retryDelay,
	type Wait,
	waitFor,
} from "../runs";
import type { NotificationItem } from "./types";

export type NotificationWatchClient = {
	notifications: {
		watch: (
			input: { phone?: boolean } | undefined,
			options: { signal: AbortSignal },
		) => Promise<AsyncIterable<NotificationItem>>;
	};
};

export type FollowNotificationsOptions = {
	client: NotificationWatchClient;
	phone?: boolean;
	signal: AbortSignal;
	onItem: (item: NotificationItem) => void;
	onConnection?: (connection: RunStreamConnection) => void;
	wait?: Wait;
};

export async function followNotifications({
	client,
	phone = false,
	signal,
	onItem,
	onConnection,
	wait = waitFor,
}: FollowNotificationsOptions): Promise<void> {
	let attempt = 0;
	onConnection?.("connecting");
	while (!signal.aborted) {
		try {
			const stream = await client.notifications.watch(
				phone ? { phone: true } : undefined,
				{ signal },
			);
			attempt = 0;
			onConnection?.("live");
			for await (const item of stream) onItem(item);
		} catch {}
		if (signal.aborted) return;
		onConnection?.("reconnecting");
		const delay = retryDelay(attempt);
		attempt += 1;
		await wait(delay, signal);
	}
}
