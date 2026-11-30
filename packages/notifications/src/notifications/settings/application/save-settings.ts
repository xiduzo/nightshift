import type { PersonActor } from "@nightshift/engine";
import {
	applyPatch,
	defaultSettings,
	type NotificationSettings,
	type NotificationSettingsPatch,
	notificationSettingsPatchSchema,
} from "../domain/notification-settings";
import type { SettingsStore } from "./ports";

export type SaveSettingsPorts = {
	settingsStore: Pick<SettingsStore, "get" | "put">;
	timeZone: string;
};

export type SaveSettings = { patch: NotificationSettingsPatch };

export const saveSettings =
	(ports: SaveSettingsPorts) =>
	async (
		actor: PersonActor,
		request: SaveSettings,
	): Promise<NotificationSettings> => {
		const { personId } = actor;
		const patch = notificationSettingsPatchSchema.parse(request.patch);
		const current =
			(await ports.settingsStore.get(personId)) ??
			defaultSettings(ports.timeZone);
		const next = applyPatch(current, patch);
		await ports.settingsStore.put(personId, next);
		return next;
	};
