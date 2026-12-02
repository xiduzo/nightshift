import { beforeEach, describe, expect, test } from "bun:test";
import { notificationSettings } from "@nightshift/db/schema";
import { migratedDb } from "@nightshift/db/testing";
import { eq } from "drizzle-orm";
import {
	defaultSettings,
	type NotificationSettings,
} from "../../domain/notification-settings";
import { drizzleSettingsStore } from "./drizzle-settings-store";

const SAVED: NotificationSettings = {
	events: {
		gateOpened: true,
		runFinished: false,
		runFailed: true,
		deviceWait: false,
	},
	quietHours: { start: "22:30", end: "06:45" },
	timeZone: "Europe/Amsterdam",
	screens: { web: true, expo: false, desktop: true },
	holdMinutes: 10,
	pushUrgencies: ["now", "later"],
};

async function memoryDb() {
	const db = await migratedDb();
	return db;
}

describe("SettingsStore over drizzle: the rows it reads", () => {
	test("a row of another shape is refused, not repaired", async () => {
		const db = await memoryDb();
		const store = drizzleSettingsStore({ db });
		const row = {
			personId: "ada",
			screens: JSON.stringify(SAVED.screens),
			pushUrgencies: JSON.stringify(SAVED.pushUrgencies),
			timeZone: "UTC",
		};
		for (const odd of [
			{ screens: "not json" },
			{ screens: '{"expo":false}' },
			{ pushUrgencies: '["soon"]' },
			{ pushUrgencies: "null" },
			{ timeZone: "Mars/Olympus" },
		]) {
			await db
				.insert(notificationSettings)
				.values({ ...row, ...odd })
				.onConflictDoUpdate({
					target: notificationSettings.personId,
					set: { ...row, ...odd },
				});
			await expect(store.get("ada")).rejects.toThrow();
		}
		await db
			.update(notificationSettings)
			.set(row)
			.where(eq(notificationSettings.personId, "ada"));
		expect(await store.get("ada")).toMatchObject({
			screens: SAVED.screens,
			pushUrgencies: SAVED.pushUrgencies,
			timeZone: "UTC",
		});
	});
});

const make = async () => ({
	settingsStore: drizzleSettingsStore({ db: await memoryDb() }),
});

describe("SettingsStore over drizzle", () => {
	let under: Awaited<ReturnType<typeof make>>;
	beforeEach(async () => {
		under = await make();
	});

	test("a Person who saved nothing has no settings", async () => {
		expect(await under.settingsStore.get("ada")).toBeNull();
	});

	test("gives back what was put, for that Person only", async () => {
		await under.settingsStore.put("ada", SAVED);
		expect(await under.settingsStore.get("ada")).toEqual(SAVED);
		expect(await under.settingsStore.get("bob")).toBeNull();
	});

	test("a put replaces what the Person had, also no quiet hours and no urgencies", async () => {
		await under.settingsStore.put("ada", SAVED);
		const next = {
			...defaultSettings("UTC"),
			quietHours: null,
			pushUrgencies: [],
		};
		await under.settingsStore.put("ada", next);
		expect(await under.settingsStore.get("ada")).toEqual(next);
	});
});
