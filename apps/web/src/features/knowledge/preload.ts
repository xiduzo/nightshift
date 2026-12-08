import type { QueryClient } from "@tanstack/react-query";

import { preloadQuery } from "@/shared/preload";

import { knowledgeQueries } from "./queries";

export function preloadKnowledgePage(
	queryClient: QueryClient,
	projectId: string,
) {
	preloadQuery(queryClient, knowledgeQueries.get(projectId));
}
