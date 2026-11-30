import { useFollowHost } from "@nightshift/client";
import { type QueryClient, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "@tanstack/react-router";
import { useEffect, useMemo } from "react";

import { client, orpc } from "@/shared/api";
import {
	browserName,
	currentSubscription,
	onNotificationClick,
	ownScreenId,
	serviceWorker,
	setOwnScreenId,
	subscriptionParts,
} from "./browser";
import { browserNotifications } from "./browser-notifications";
import { notificationMutations, notificationQueries } from "./queries";

export function useNotificationStream() {
	const queryClient = useQueryClient();
	const router = useRouter();
	const shown = useMemo(
		() => browserNotifications((path) => void router.navigate({ href: path })),
		[router],
	);
	useFollowHost({ client, orpc }, { shown });

	useEffect(() => {
		void serviceWorker().then(() => renewOwnScreen(queryClient));
		return onNotificationClick((path) => void router.navigate({ href: path }));
	}, [queryClient, router]);
}

export function NotificationStream() {
	useNotificationStream();
	return null;
}

async function renewOwnScreen(queryClient: QueryClient): Promise<void> {
	try {
		const own = ownScreenId();
		if (!own || Notification.permission !== "granted") return;
		const subscription = await currentSubscription();
		if (!subscription) return;
		const screens = await queryClient.fetchQuery(notificationQueries.screens());
		if (!screens.some((screen) => screen.id === own)) {
			await subscription.unsubscribe();
			setOwnScreenId(null);
			return;
		}
		const screen = await queryClient
			.getMutationCache()
			.build(queryClient, notificationMutations.registerScreen())
			.execute({
				kind: "web",
				...browserName(),
				...subscriptionParts(subscription),
			});
		setOwnScreenId(screen.id);
	} catch {}
}
