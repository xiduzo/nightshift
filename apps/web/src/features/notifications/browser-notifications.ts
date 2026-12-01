import {
	ScreenUnavailable,
	type ShownNotifications,
	webPathOf,
} from "@nightshift/client";
import { toast } from "sonner";

import {
	closeNotifications,
	listNotifications,
	showNotification,
} from "./browser";

async function onScreen<T>(work: () => Promise<T>): Promise<T> {
	try {
		return await work();
	} catch (error) {
		if (error instanceof DOMException) {
			throw new ScreenUnavailable(error.message, { cause: error });
		}
		throw error;
	}
}

export function browserNotifications(
	open: (path: string) => void,
): ShownNotifications {
	return {
		async show(notice) {
			const { title, body } = await notice.describe();
			const path = webPathOf(notice.route);
			const granted =
				typeof Notification !== "undefined" &&
				Notification.permission === "granted";
			if (document.hasFocus() || !granted) {
				toast(title, {
					id: notice.data.key,
					description: body,
					action: { label: "Open", onClick: () => open(path) },
				});
				return;
			}
			await onScreen(() =>
				showNotification({
					key: notice.data.key,
					kind: notice.data.kind,
					title,
					body,
					path,
					onClick: () => open(path),
				}),
			);
		},
		async close(key) {
			toast.dismiss(key);
			await onScreen(() => closeNotifications(key));
		},
		list: () => onScreen(listNotifications),
	};
}
