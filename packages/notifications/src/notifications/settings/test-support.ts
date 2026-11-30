import { migratedDb } from "@nightshift/db/testing";
import { drizzleSettingsStore } from "./adapters/out/drizzle-settings-store";

export async function settingsPorts() {
	return {
		settingsStore: drizzleSettingsStore({
			db: await migratedDb(),
			timeZone: "UTC",
		}),
		timeZone: "UTC",
	};
}
