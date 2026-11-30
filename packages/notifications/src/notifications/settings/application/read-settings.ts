import type { PersonActor } from "@nightshift/engine";
import type { NotificationSettings } from "../domain/notification-settings";
import type { findSettings } from "./find-settings";

export type ReadSettingsPorts = {
	findSettings: ReturnType<typeof findSettings>;
};

export const readSettings =
	(ports: ReadSettingsPorts) =>
	async (actor: PersonActor): Promise<NotificationSettings> =>
		ports.findSettings({ personId: actor.personId });
