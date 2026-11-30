import { useQueryClient } from "@tanstack/react-query";
import { useCallback } from "react";

import type { ApiQueryUtils } from "../api";
import { createRunQueries } from "./queries";

export function useRunPrefetch(orpc: ApiQueryUtils): (runId: string) => void {
	const queryClient = useQueryClient();
	return useCallback(
		(runId: string) => {
			void queryClient.prefetchQuery(createRunQueries(orpc).get(runId));
		},
		[queryClient, orpc],
	);
}
