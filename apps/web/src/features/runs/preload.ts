import type { QueryClient } from "@tanstack/react-query";

import { preloadInfiniteQuery, preloadQuery } from "@/shared/preload";

import { projectRunsQuery } from "./list";
import { runQueries } from "./queries";

export function preloadRunPage(queryClient: QueryClient, runId: string) {
	preloadQuery(queryClient, runQueries.get(runId));
	preloadQuery(queryClient, runQueries.artifacts(runId, false));
}

export function preloadProjectRunsPage(
	queryClient: QueryClient,
	projectId: string,
) {
	preloadInfiniteQuery(queryClient, projectRunsQuery(projectId));
}
