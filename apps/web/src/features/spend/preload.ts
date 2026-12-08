import type { QueryClient } from "@tanstack/react-query";

import { preloadQuery } from "@/shared/preload";

import { spendQuery } from "./queries";

export function preloadSpendPage(queryClient: QueryClient) {
	preloadQuery(queryClient, spendQuery());
}
