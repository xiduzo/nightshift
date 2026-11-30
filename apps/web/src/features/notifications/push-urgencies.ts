import { useQuery } from "@tanstack/react-query";

import type { NotificationSettings } from "@/shared/api";
import { notificationQueries } from "./queries";

export function usePushUrgencies():
	| NotificationSettings["pushUrgencies"]
	| undefined {
	const settings = useQuery(notificationQueries.settings());
	return settings.data?.pushUrgencies;
}
