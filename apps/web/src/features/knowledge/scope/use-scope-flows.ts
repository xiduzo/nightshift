import { type ScopePlace, scopePlaces } from "@nightshift/client";
import type { ProjectFlowMap } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { flowQueries } from "@/features/flows";

/** The flows of a project change rarely while a person checks notes. */
const STALE_MS = 30_000;

/** The flows of a project, for the words and the choices of where a note applies. */
export type ScopeFlows = {
	/** The flows by name. Undefined while they load, or when they did not load. */
	flows: ProjectFlowMap | undefined;
	/** Each flow with the steps a note can apply to. */
	places: readonly ScopePlace[];
};

/**
 * The flows of a project, read once for every note on the page. While
 * they load, a note names its flow and its step as its file does.
 */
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
