import {
	createGateQueries,
	createRunQueries,
	pushDataOf,
	routeOf,
} from "@nightshift/client";
import { useQueryClient } from "@tanstack/react-query";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";

import { useHostQueries } from "@/features/access";
import { pushReadsOf } from "./push-data";

const JUST_READ_MS = 5_000;

export function usePushPrefetch(): void {
	const queryClient = useQueryClient();
	const runQueries = useHostQueries(createRunQueries);
	const gateQueries = useHostQueries(createGateQueries);

	useEffect(() => {
		const read = (notification: Notifications.Notification) => {
			const data = pushDataOf(notification.request.content.data);
			if (!data) return;
			const reads = pushReadsOf(routeOf(data));
			if (reads.runId) {
				void queryClient.prefetchQuery({
					...runQueries.get(reads.runId),
					staleTime: JUST_READ_MS,
				});
			}
			if (reads.gates) {
				void queryClient.prefetchQuery({
					...gateQueries.open(),
					staleTime: JUST_READ_MS,
				});
			}
		};
		const received = Notifications.addNotificationReceivedListener(read);
		const tapped = Notifications.addNotificationResponseReceivedListener(
			(response) => {
				if (
					response.actionIdentifier !== Notifications.DEFAULT_ACTION_IDENTIFIER
				) {
					return;
				}
				read(response.notification);
			},
		);
		return () => {
			received.remove();
			tapped.remove();
		};
	}, [queryClient, runQueries, gateQueries]);
}
