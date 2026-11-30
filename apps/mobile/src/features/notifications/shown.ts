import {
	pushDataOf,
	type ReadGate,
	type ShownNotifications,
} from "@nightshift/client";
import * as Notifications from "expo-notifications";

import { inFrontPlace, showBanner } from "./in-front";
import {
	type ShownNotification,
	showInFront,
	shownAtMs,
	shownWithKey,
	staleShown,
} from "./push-data";

async function shown(): Promise<ShownNotification[]> {
	const presented = await Notifications.getPresentedNotificationsAsync();
	return presented.map((notification) => ({
		id: notification.request.identifier,
		key: pushDataOf(notification.request.content.data)?.key ?? null,
		at: shownAtMs(notification.date),
	}));
}

async function dismiss(ids: string[]): Promise<void> {
	await Promise.all(
		ids.map((id) =>
			Notifications.dismissNotificationAsync(id).catch(() => undefined),
		),
	);
}

export async function dismissKey(key: string): Promise<void> {
	await dismiss(shownWithKey(await shown(), key));
}

export function dismissOne(id: string): Promise<void> {
	return dismiss([id]);
}

export async function dismissStale(
	open: readonly ReadGate[],
	readAt: number,
): Promise<void> {
	await dismiss(staleShown(await shown(), open, readAt));
}

export const phoneNotifications: ShownNotifications = {
	show(notice) {
		if (showInFront(notice.data, inFrontPlace())) {
			showBanner({ title: notice.title, data: notice.data });
		}
	},
	close: (key) => dismissKey(key),
	async list() {
		return (await shown()).map(({ id, key, at }) => ({
			key,
			at,
			dismiss: () => dismissOne(id),
		}));
	},
};
