import { GATE_URGENCIES } from "@nightshift/flows";

import type { ApiQueryUtils } from "../api";
import type { NotificationSettings, NotificationSettingsPatch } from "./types";

export function applySettingsPatch(
	settings: NotificationSettings,
	patch: NotificationSettingsPatch,
): NotificationSettings {
	return {
		events: { ...settings.events, ...patch.events },
		quietHours:
			patch.quietHours === undefined ? settings.quietHours : patch.quietHours,
		timeZone: patch.timeZone ?? settings.timeZone,
		screens: { ...settings.screens, ...patch.screens },
		holdMinutes: patch.holdMinutes ?? settings.holdMinutes,
		pushUrgencies: patch.pushUrgencies
			? GATE_URGENCIES.filter((u) => patch.pushUrgencies?.includes(u))
			: settings.pushUrgencies,
	};
}

export function createNotificationQueries(orpc: ApiQueryUtils) {
	return {
		all: () => orpc.notifications.key(),
		settings: () => orpc.notifications.settings.get.queryOptions(),
		screens: () => orpc.notifications.targets.list.queryOptions(),
		webPushKey: () => ({
			...orpc.notifications.webPush.key.queryOptions(),
			staleTime: Number.POSITIVE_INFINITY,
		}),
	};
}
