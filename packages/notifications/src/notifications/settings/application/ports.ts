import type { NotificationSettings } from "../domain/notification-settings";

export type SettingsStore = {
	get(personId: string): Promise<NotificationSettings | null>;
	put(personId: string, settings: NotificationSettings): Promise<void>;
};
