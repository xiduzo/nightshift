import type { Database } from "@nightshift/db";
import { localZone } from "@nightshift/time";
import { drizzleSettingsStore } from "./adapters/out/drizzle-settings-store";
import { findSettings } from "./application/find-settings";
import { readSettings } from "./application/read-settings";
import { saveSettings } from "./application/save-settings";

export type SettingsDeps = {
	db: Database;
	timeZone?: string;
};

export type Settings = {
	find: ReturnType<typeof findSettings>;
	read: ReturnType<typeof readSettings>;
	save: ReturnType<typeof saveSettings>;
};

export function wireSettings(deps: SettingsDeps): Settings {
	const timeZone = deps.timeZone ?? localZone();
	const ports = {
		timeZone,
		settingsStore: drizzleSettingsStore({ db: deps.db, timeZone }),
	};
	const find = findSettings(ports);
	return {
		find,
		read: readSettings({ findSettings: find }),
		save: saveSettings(ports),
	};
}
