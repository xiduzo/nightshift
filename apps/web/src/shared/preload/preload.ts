import type {
	EnsureInfiniteQueryDataOptions,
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

export function preloadInfiniteQuery<
	TQueryFnData,
	TError,
	TData,
	TQueryKey extends QueryKey,
	TPageParam,
>(
	queryClient: QueryClient,
	options: EnsureInfiniteQueryDataOptions<
		TQueryFnData,
		TError,
		TData,
		TQueryKey,
		TPageParam
	>,
): void {
	if (typeof window === "undefined") return;
	void queryClient.ensureInfiniteQueryData(options).catch(() => undefined);
}
