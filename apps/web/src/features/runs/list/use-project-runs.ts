import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { runQueries } from "../queries";

const RUNS_PER_PAGE = 15;

export function projectRunsQuery(projectId: string) {
	return runQueries.pages({ projectId, order: "activity" }, RUNS_PER_PAGE);
}

export function useProjectRuns(projectId: string) {
	const query = useInfiniteQuery(projectRunsQuery(projectId));
	const runs = useMemo(() => query.data?.pages.flat(), [query.data]);
	return { ...query, runs };
}
