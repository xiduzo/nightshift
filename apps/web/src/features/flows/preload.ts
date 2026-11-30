import type { QueryClient } from "@tanstack/react-query";

import { preloadQuery } from "@/shared/api";

import { flowQueries } from "./queries";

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
