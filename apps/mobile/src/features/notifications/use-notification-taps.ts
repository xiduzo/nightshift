import { pushDataOf, routeOf } from "@nightshift/client";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";

import { openPhoneRoute } from "./open-route";

function open(response: Notifications.NotificationResponse): boolean {
	if (response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER) {
		return false;
	}
	const data = pushDataOf(response.notification.request.content.data);
	if (!data) return false;
	openPhoneRoute(routeOf(data));
	return true;
}

export function useNotificationTaps(): void {
	useEffect(() => {
		const last = Notifications.getLastNotificationResponse();
		if (last && open(last)) Notifications.clearLastNotificationResponse();
		const subscription = Notifications.addNotificationResponseReceivedListener(
			(response) => {
				if (open(response)) Notifications.clearLastNotificationResponse();
			},
		);
		return () => subscription.remove();
	}, []);
}
