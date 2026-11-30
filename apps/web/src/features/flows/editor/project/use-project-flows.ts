import type { Flow } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";

import { flowQueries } from "../../queries";

const STALE_MS = 30_000;

export type ProjectFlows = {
	flows: Readonly<Record<string, Flow | null>> | undefined;
	isLoading: boolean;
};

export function useProjectFlows(
	projectId: string,
	except?: string,
): ProjectFlows {
	const map = useQuery({
		...flowQueries.map(projectId),
		staleTime: STALE_MS,
		refetchOnWindowFocus: false,
		meta: { quietErrors: true },
	});
	const flows = useMemo(() => {
		if (!map.data) return undefined;
		if (except === undefined || !Object.hasOwn(map.data, except)) {
			return map.data;
		}
		const { [except]: _open, ...others } = map.data;
		return others;
	}, [map.data, except]);
	return { flows, isLoading: map.isPending };
}
