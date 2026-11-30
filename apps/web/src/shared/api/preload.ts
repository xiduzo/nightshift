import type {
	EnsureQueryDataOptions,
	QueryClient,
	QueryKey,
} from "@tanstack/react-query";

export function preloadQuery<
	TQueryFnData,
	TError,
	TData,
	TQueryKey extends QueryKey,
>(
	queryClient: QueryClient,
	options: EnsureQueryDataOptions<TQueryFnData, TError, TData, TQueryKey>,
): void {
	if (typeof window === "undefined") return;
	void queryClient.ensureQueryData(options).catch(() => undefined);
}
