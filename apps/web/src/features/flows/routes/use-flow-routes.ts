import type { FlowRoutes } from "@nightshift/client";
import type { Flow } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import type { MetroTraffic } from "../metro";
import { useCleanerWait } from "../schedules";
import { handleMarks, handlesOf } from "./handles";
import { routeQueries } from "./queries";

const CHANGES_DAYS = 30;

export function useFlowRoutes(projectId: string, flow: Flow, flowName: string) {
	const query = useQuery(routeQueries.flow(projectId, flowName));
	const changes = useQuery({
		...routeQueries.changes(projectId, flowName, CHANGES_DAYS),
		meta: { quietErrors: true },
	}).data;
	const cleaner = useCleanerWait(projectId, flowName);
	const routes = query.data;
	const traffic = useMemo(
		() => (routes ? trafficOf(routes) : undefined),
		[routes],
	);
	const starts = cleaner?.starts;
	const minutes = cleaner?.minutes;
	const handles = useMemo(
		() =>
			handlesOf(
				flow,
				routes ?? EMPTY,
				changes?.moves ?? [],
				starts && minutes !== undefined ? { starts, minutes } : null,
			),
		[flow, routes, changes?.moves, starts, minutes],
	);
	const marks = useMemo(() => handleMarks(handles), [handles]);
	return {
		routes,
		traffic,
		loading: query.isPending,
		changes,
		handles,
		marks,
		cleaner,
	};
}

const EMPTY: FlowRoutes = {
	runs: 0,
	from: null,
	to: null,
	edges: {},
	stations: {},
	averageMs: null,
	longestMs: null,
	costUsd: 0,
	ends: [],
	startsByHour: [],
	cleanerByHour: [],
	cleaner: null,
	energyWh: null,
	stops: [],
	failedUsd: 0,
};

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
