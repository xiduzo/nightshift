import {
	PUSH_ACTION,
	PUSH_ANDROID_CHANNEL,
	PUSH_CATEGORY,
} from "@nightshift/client";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

const DECIDE_ACTIONS: Notifications.NotificationAction[] = [
	{
		identifier: PUSH_ACTION.approve,
		buttonTitle: "Approve",
		options: { opensAppToForeground: false, isAuthenticationRequired: false },
	},
	{
		identifier: PUSH_ACTION.reject,
		buttonTitle: "Reject",
		options: {
			opensAppToForeground: false,
			isAuthenticationRequired: false,
			isDestructive: true,
		},
	},
];

export async function defineCategories(): Promise<void> {
	await Notifications.setNotificationCategoryAsync(
		PUSH_CATEGORY.decide,
		DECIDE_ACTIONS,
	);
	await Notifications.setNotificationCategoryAsync(PUSH_CATEGORY.open, []);
	await Notifications.setNotificationCategoryAsync(PUSH_CATEGORY.run, []);
	if (Platform.OS !== "android") return;
	await Promise.all([
		Notifications.setNotificationChannelAsync(PUSH_ANDROID_CHANNEL.gates, {
			name: "Gates",
			description: "A Gate waits for your answer.",
			importance: Notifications.AndroidImportance.HIGH,
		}),
		Notifications.setNotificationChannelAsync(PUSH_ANDROID_CHANNEL.runs, {
			name: "Runs",
			description: "A run finished or failed.",
			importance: Notifications.AndroidImportance.DEFAULT,
		}),
	]);
}
