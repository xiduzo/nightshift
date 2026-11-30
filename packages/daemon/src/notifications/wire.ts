import type { Auth } from "@nightshift/auth";
import type { Database } from "@nightshift/db";
import { deviceDirectory } from "@nightshift/devices";
import type { Engine } from "@nightshift/engine";
import type { SettingsStore } from "@nightshift/engine/settings";
import {
	createDesktopChannel,
	createExpoChannel,
	createInAppChannel,
	createNotifications,
	type DesktopNotifier,
	type DesktopWindow,
	engineRunEvents,
	type Notifications,
	oneSenderPerSpace,
	systemDesktopNotifier,
} from "@nightshift/notifications";

import {
	type DaemonEnv,
	type HotRegistry,
	type HotSlots,
	webPushSubject,
} from "../runtime";

export type DesktopScreen = {
	notifier: DesktopNotifier;
	window?: DesktopWindow;
};

export type NotificationsWiring = {
	db: Database;
	auth: Auth;
	env: DaemonEnv;
	engine: Parameters<typeof engineRunEvents>[0] &
		Pick<Engine, "onSchedulesChanged">;
	settings: SettingsStore;
	device: { id: string; name: string };
	owner: { userId: string; spaceId: string };
	desktop: DesktopScreen | "system" | undefined;
	slots: Pick<HotSlots<HotRegistry>, "keep" | "replace">;
};

export function sendsPushesFor(
	db: Database,
	settings: SettingsStore,
	owner: { spaceId: string },
): (spaceId: string) => Promise<boolean> {
	const directory = deviceDirectory(db);
	return oneSenderPerSpace({
		isHost: () => settings.current().host,
		hostedElsewhere: (spaceId) => directory.hostedElsewhere(spaceId),
		ownPersonalSpaceId: async () => owner.spaceId,
	});
}

export async function wireNotifications(
	wiring: NotificationsWiring,
): Promise<Notifications> {
	const { db, env, settings, device, owner } = wiring;
	const inApp = await wiring.slots.keep("nightshiftInApp", createInAppChannel);
	const desktop = desktopScreen(wiring.desktop, env);
	const desktopChannel = desktop
		? createDesktopChannel({
				deviceId: device.id,
				ownerId: owner.userId,
				notifier: desktop.notifier,
				...(desktop.window ? { window: desktop.window } : {}),
				streamHere: (personId) => inApp.isActiveHere(personId),
			})
		: null;
	const notifications = await wiring.slots.replace(
		"nightshiftNotifications",
		() =>
			createNotifications({
				db,
				auth: wiring.auth,
				events: engineRunEvents(wiring.engine),
				sendsFor: sendsPushesFor(db, settings, owner),
				inApp,
				webPush: { subject: webPushSubject(env) },
				push: {
					...(desktopChannel ? { desktop: desktopChannel } : {}),
					expo: createExpoChannel({
						...(env.EXPO_ACCESS_TOKEN?.trim()
							? { accessToken: env.EXPO_ACCESS_TOKEN.trim() }
							: {}),
					}),
				},
			}),
		(before) => before.stop(),
	);
	void notifications.start();
	wiring.engine.onSchedulesChanged((spaceId, projectId) =>
		notifications.schedulesChanged(spaceId, projectId),
	);
	if (desktopChannel) {
		await notifications.targets.registerDesktop(owner.userId, {
			kind: "desktop",
			name: device.name,
			platform: process.platform,
			endpoint: device.id,
		});
	}
	return notifications;
}

function desktopScreen(
	option: DesktopScreen | "system" | undefined,
	env: DaemonEnv,
): DesktopScreen | null {
	if (!option) return null;
	if (option !== "system") return option;
	if (env.NIGHTSHIFT_DESKTOP_NOTIFICATIONS?.trim().toLowerCase() === "off") {
		return null;
	}
	const notifier = systemDesktopNotifier({
		pageUrl: (path) => new URL(path, env.CORS_ORIGIN).toString(),
	});
	return notifier ? { notifier } : null;
}
