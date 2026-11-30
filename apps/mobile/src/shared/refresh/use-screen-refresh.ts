import { useCallback, useEffect, useRef } from "react";

type Refetch = () => Promise<unknown>;

export function useScreenRefresh(
	refetches: readonly Refetch[],
): () => Promise<unknown> {
	const latest = useRef(refetches);
	useEffect(() => {
		latest.current = refetches;
	});

	return useCallback(
		() => Promise.allSettled(latest.current.map((refetch) => refetch())),
		[],
	);
}
