import type { ApiQueryUtils } from "../api";

export function createUsageQueries(orpc: ApiQueryUtils) {
	return {
		outbox: () => orpc.usage.outbox.queryOptions(),
		catalog: () => ({
			...orpc.usage.catalog.queryOptions(),
			staleTime: Number.POSITIVE_INFINITY,
		}),
		resetId: () => orpc.usage.resetId.mutationOptions(),
	};
}
