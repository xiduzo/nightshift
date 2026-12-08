import type { QueryClient } from "@tanstack/react-query";

import { preloadQuery } from "@/shared/preload";

import { dashboardQueries } from "./queries";

export function preloadHomePage(queryClient: QueryClient) {
	preloadQuery(queryClient, dashboardQueries.summary());
}

export function preloadProjectDashboardPage(
	queryClient: QueryClient,
	projectId: string,
) {
	preloadQuery(queryClient, dashboardQueries.summary({ projectId }));
}
