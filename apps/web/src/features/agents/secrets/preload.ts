import type { QueryClient } from "@tanstack/react-query";

import { preloadQuery } from "@/shared/preload";

import { connectionQueries } from "../queries";

export function preloadSecretsPage(queryClient: QueryClient) {
	preloadQuery(queryClient, connectionQueries.list());
}
