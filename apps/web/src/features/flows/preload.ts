import type { QueryClient } from "@tanstack/react-query";

import { settingsQueries } from "@/features/settings";
import { preloadQuery } from "@/shared/preload";

import { flowHealthQueries, flowQueries } from "./queries";
import { scheduleQueries } from "./schedules";

export function preloadFlowsPage(queryClient: QueryClient, projectId: string) {
	preloadQuery(queryClient, flowQueries.list(projectId));
	preloadQuery(queryClient, scheduleQueries.listLive(projectId));
	preloadQuery(queryClient, flowHealthQueries.summary({ projectId }));
	preloadQuery(queryClient, settingsQueries.get());
}

export function preloadFlowPage(
	queryClient: QueryClient,
	projectId: string,
	name: string,
) {
	preloadQuery(queryClient, {
		...flowQueries.get(projectId, name),
		meta: { quietErrors: true },
	});
	preloadQuery(queryClient, {
		...flowQueries.map(projectId),
		meta: { quietErrors: true },
	});
}
