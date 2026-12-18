import type { FlowRoutes } from "@nightshift/client";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { MetroTraffic } from "../metro";
import { routeQueries } from "./queries";

export function useFlowRoutes(projectId: string, flowName: string) {
	const query = useQuery(routeQueries.flow(projectId, flowName));
	const routes = query.data;
	const traffic = useMemo(
		() => (routes ? trafficOf(routes) : undefined),
		[routes],
	);
	return { routes, traffic, loading: query.isPending };
}

function trafficOf(routes: FlowRoutes): MetroTraffic | undefined {
	if (routes.runs === 0) return undefined;
	return {
		runs: routes.runs,
		edges: new Map(Object.entries(routes.edges)),
		nodes: new Map(
			Object.entries(routes.stations).map(([id, facts]) => [id, facts.visits]),
		),
		costs: new Map(
			Object.entries(routes.stations).map(([id, facts]) => [id, facts.costUsd]),
		),
	};
}
