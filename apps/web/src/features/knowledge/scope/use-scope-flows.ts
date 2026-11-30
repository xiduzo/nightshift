import { type ScopePlace, scopePlaces } from "@nightshift/client";
import type { ProjectFlowMap } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { flowQueries } from "@/features/flows";

const STALE_MS = 30_000;

export type ScopeFlows = {
	flows: ProjectFlowMap | undefined;
	places: readonly ScopePlace[];
};

export function useScopeFlows(projectId: string): ScopeFlows {
	const map = useQuery({
		...flowQueries.map(projectId),
		staleTime: STALE_MS,
		meta: { quietErrors: true },
	});
	const flows = map.data;
	const places = useMemo(() => (flows ? scopePlaces(flows) : []), [flows]);
	return { flows, places };
}
