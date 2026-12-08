import type { QueryClient } from "@tanstack/react-query";

import { profileQueries } from "@/features/agents";
import { preloadQuery } from "@/shared/preload";

import { settingsQueries } from "./queries";

export function preloadSettingsPage(queryClient: QueryClient) {
	preloadQuery(queryClient, settingsQueries.get());
	preloadQuery(queryClient, profileQueries.list());
}
