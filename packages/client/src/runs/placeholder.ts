import { FLOW_VERSION, isRecord } from "@nightshift/flows";
import type { QueryClient } from "@tanstack/react-query";

import type { ApiQueryUtils } from "../api";
import type { RunDetail, RunSummary } from "./types";

function isRun(value: unknown, runId: string): value is RunSummary {
	return isRecord(value) && value.id === runId && "projectId" in value;
}

function runIn(data: unknown, runId: string): RunSummary | undefined {
	const lists: unknown[][] = [];
	if (Array.isArray(data)) lists.push(data);
	else if (isRecord(data)) {
		if (Array.isArray(data.pages)) {
			for (const page of data.pages) if (Array.isArray(page)) lists.push(page);
		}
		const lastNight = data.lastNight;
		if (isRecord(lastNight) && Array.isArray(lastNight.latest)) {
			lists.push(lastNight.latest);
		}
	}
	for (const list of lists) {
		const found = list.find((item) => isRun(item, runId));
		if (found) {
			const { group: _group, ...run } = found as RunSummary & {
				group?: string;
			};
			return run;
		}
	}
	return undefined;
}

export function cachedRunSummary(
	queryClient: QueryClient,
	orpc: ApiQueryUtils,
	runId: string,
): RunSummary | undefined {
	const cache = queryClient.getQueryCache();
	const queries = [
		...cache.findAll({ queryKey: orpc.runs.list.key() }),
		...cache.findAll({ queryKey: orpc.dashboard.summary.key() }),
	].sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt);
	for (const query of queries) {
		const run = runIn(query.state.data, runId);
		if (run) return run;
	}
	return startedRun(queryClient, orpc, runId);
}

function startedRun(
	queryClient: QueryClient,
	orpc: ApiQueryUtils,
	runId: string,
): RunSummary | undefined {
	const starts = queryClient.getMutationCache().findAll({
		mutationKey: orpc.runs.start.mutationKey(),
		status: "success",
	});
	for (const start of starts) {
		if (isRun(start.state.data, runId)) return start.state.data;
	}
	return undefined;
}

export function runDetailOfSummary(run: RunSummary): RunDetail {
	return {
		...run,
		flow: {
			version: FLOW_VERSION,
			inputs: [],
			outputs: [],
			start: "",
			nodes: [],
			edges: [],
		},
		calledFlows: {},
		flowRevision: null,
		steps: [],
		traversals: {},
		calledTraversals: [],
		takeOverCommand: null,
		resumes: [],
		resumeStepId: null,
		commands: [],
		handOffs: [],
		variables: [],
		leases: [],
		services: [],
	};
}

export function runPlaceholder(
	queryClient: QueryClient,
	orpc: ApiQueryUtils,
	runId: string,
): RunDetail | undefined {
	const run = cachedRunSummary(queryClient, orpc, runId);
	return run ? runDetailOfSummary(run) : undefined;
}
