import { useInfiniteQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { runQueries } from "../queries";

export function useProjectRuns(projectId: string, pageSize: number) {
	const query = useInfiniteQuery(
		runQueries.pages({ projectId, order: "activity" }, pageSize),
	);
	const runs = useMemo(() => query.data?.pages.flat(), [query.data]);
	return { ...query, runs };
}
