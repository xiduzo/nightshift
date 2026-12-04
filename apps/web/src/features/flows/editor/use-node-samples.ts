import {
	type NodeSample,
	nodeSamples,
	type RunDetail,
} from "@nightshift/client";
import type { Flow } from "@nightshift/flows";
import {
	type UseQueryResult,
	useQueries,
	useQuery,
} from "@tanstack/react-query";
import { useMemo } from "react";
import { runQueries } from "@/features/runs/flows-port";
import { useFlowShape } from "../canvas";

const PROJECT_RUNS = 50;
const SAMPLE_RUNS = 3;

function details(
	results: UseQueryResult<RunDetail>[],
): (RunDetail | undefined)[] {
	return results.map((result) => result.data);
}

export function useNodeSamples({
	projectId,
	flowName,
	flow,
	runId,
}: {
	projectId: string;
	flowName: string;
	flow: Flow;
	runId?: string;
}): ReadonlyMap<string, NodeSample> | null {
	const shape = useFlowShape(flow);
	const runs = useQuery({
		...runQueries.ofProject(projectId, PROJECT_RUNS),
		enabled: runId === undefined,
		meta: { quietErrors: true },
	});
	const ids = useMemo(
		() =>
			runId !== undefined
				? [runId]
				: (runs.data ?? [])
						.filter((run) => run.flowName === flowName)
						.sort((a, b) => b.createdAt - a.createdAt)
						.slice(0, SAMPLE_RUNS)
						.map((run) => run.id),
		[runs.data, flowName, runId],
	);
	const loaded = useQueries({
		queries: ids.map((id) => ({
			...runQueries.get(id),
			meta: { quietErrors: true },
		})),
		combine: details,
	});
	return useMemo(() => {
		const runsOfFlow = loaded.filter((run) => run !== undefined);
		return runsOfFlow.length === 0 ? null : nodeSamples(runsOfFlow, shape);
	}, [loaded, shape]);
}
