import type { QueryClient } from "@tanstack/react-query";

import { preloadQuery } from "@/shared/api";

import { runQueries } from "./queries";

export function preloadRunPage(queryClient: QueryClient, runId: string) {
	preloadQuery(queryClient, runQueries.get(runId));
	preloadQuery(queryClient, runQueries.artifacts(runId, false));
}
