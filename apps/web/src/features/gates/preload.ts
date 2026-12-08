import type { QueryClient } from "@tanstack/react-query";

import { preloadQuery } from "@/shared/preload";
import { gateQueries, runQueries } from "./queries";

export function preloadInboxPage(queryClient: QueryClient) {
	preloadQuery(queryClient, runQueries.sleeping());
	preloadQuery(queryClient, gateQueries.answered());
}
