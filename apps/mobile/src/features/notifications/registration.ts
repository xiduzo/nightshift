import { useMutation } from "@tanstack/react-query";
import Constants from "expo-constants";
import * as Notifications from "expo-notifications";
import { useEffect, useState } from "react";
import { Platform } from "react-native";

import { type Host, useSignedIn } from "@/features/access";
import { keptStore } from "@/shared/api";
import { usePushPermission } from "./permission";
import { targetKeyOf, withRetry } from "./retry";

function projectId(): string | null {
	const extra = Constants.expoConfig?.extra as
		| { eas?: { projectId?: string } }
		| undefined;
	return extra?.eas?.projectId ?? Constants.easConfig?.projectId ?? null;
}

export function canGetPushToken(): boolean {
	return projectId() !== null;
}

async function pushToken(): Promise<string> {
	const id = projectId();
	if (!id) {
		throw new Error(
			"No EAS project id in app.json (expo.extra.eas.projectId): Expo gives no push token.",
		);
	}
	const token = await Notifications.getExpoPushTokenAsync({ projectId: id });
	return token.data;
}

export function usePushRegistration(): void {
	const { host } = useSignedIn();
	const permission = usePushPermission();
	const register = useMutation(
		host.orpc.notifications.targets.register.mutationOptions(),
	);
	const { mutateAsync } = register;
	const [tokenChanges, setTokenChanges] = useState(0);

	useEffect(() => {
		const subscription = Notifications.addPushTokenListener(() =>
			setTokenChanges((n) => n + 1),
		);
		return () => subscription.remove();
	}, []);

	// biome-ignore lint/correctness/useExhaustiveDependencies: a new push token registers again.
	useEffect(() => {
		if (permission !== "on") return;
		const controller = new AbortController();
		void withRetry(
			async () => {
				const endpoint = await pushToken();
				const target = await mutateAsync({
					kind: "expo",
					name: Constants.deviceName ?? "Phone",
					platform: Platform.OS,
					endpoint,
				});
				await keptStore.setItemAsync(targetKeyOf(host.address), target.id);
			},
			{
				signal: controller.signal,
				onError: (error, attempt) => {
					if (__DEV__ && attempt === 0) {
						console.warn("[push] This phone did not register.", error);
					}
				},
			},
		);
		return () => controller.abort();
	}, [permission, host.address, mutateAsync, tokenChanges]);
}

export async function removeThisPhone(host: Host): Promise<void> {
	const key = targetKeyOf(host.address);
	const id = await keptStore.getItemAsync(key).catch(() => null);
	if (id) {
		await host.client.notifications.targets
			.remove({ id })
			.catch(() => undefined);
	}
	await keptStore.deleteItemAsync(key).catch(() => undefined);
}
