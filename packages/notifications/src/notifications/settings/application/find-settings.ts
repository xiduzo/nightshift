import {
	defaultSettings,
	type NotificationSettings,
} from "../domain/notification-settings";
import type { SettingsStore } from "./ports";

export type FindSettingsPorts = {
	settingsStore: Pick<SettingsStore, "get">;
	timeZone: string;
};

export type FindSettings = { personId: string };

export const findSettings =
	(ports: FindSettingsPorts) =>
	async (request: FindSettings): Promise<NotificationSettings> =>
		(await ports.settingsStore.get(request.personId)) ??
		defaultSettings(ports.timeZone);
