import { type QueryClient, useQueryClient } from "@tanstack/react-query";

import type { ApiClient, ApiQueryUtils } from "../api";
import { createLiveCache, type LiveCache } from "./cache";

export type HostApi = { client: ApiClient; orpc: ApiQueryUtils };

const caches = new WeakMap<QueryClient, WeakMap<ApiQueryUtils, LiveCache>>();

export function useLiveCache(orpc: ApiQueryUtils): LiveCache {
	const queryClient = useQueryClient();
	let byHost = caches.get(queryClient);
	if (!byHost) {
		byHost = new WeakMap();
		caches.set(queryClient, byHost);
	}
	let cache = byHost.get(orpc);
	if (!cache) {
		cache = createLiveCache({ queryClient, orpc });
		byHost.set(orpc, cache);
	}
	return cache;
}
