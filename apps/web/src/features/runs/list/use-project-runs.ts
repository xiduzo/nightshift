import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { runQueries } from "../queries";

const RUNS_PER_PAGE = 15;

export function projectRunsQuery(projectId: string) {
	return runQueries.pages({ projectId, order: "activity" }, RUNS_PER_PAGE);
}

export function useProjectRuns(projectId: string) {
	const { data, isLoading, hasNextPage, isFetchingNextPage, fetchNextPage } =
		useInfiniteQuery(projectRunsQuery(projectId));
	const runs = useMemo(() => data?.pages.flat(), [data]);
	return { runs, isLoading, hasNextPage, isFetchingNextPage, fetchNextPage };
}
