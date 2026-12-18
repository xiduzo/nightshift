import type { Actor } from "../../contract";
import type { RunDetail } from "../../read";
import { isUsualRun } from "../../run-status";
import {
	type FlowRoutes,
	flowRoutes,
	hourIn,
	ROUTE_RUNS,
	type RouteRun,
} from "../routes";
import type { DashboardRuns, EnergyEstimates } from "./ports";

export type ReadFlowRoutesPorts = {
	runs: DashboardRuns;
	energy: EnergyEstimates;
};

export const readFlowRoutes =
	(ports: ReadFlowRoutesPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			name: string;
			timeZone: string;
		},
	): Promise<FlowRoutes> => {
		const { spaceId, projectId, name } = request;
		const all = await ports.runs.list(actor, { spaceId, projectId });
		const ended = all
			.filter(
				(run) =>
					run.flowName === name && run.endedAt !== null && isUsualRun(run),
			)
			.sort((a, b) => b.createdAt - a.createdAt)
			.slice(0, ROUTE_RUNS);
		const details = await Promise.all(
			ended.map((run) => ports.runs.get(actor, { spaceId, runId: run.id })),
		);
		const endNodes = new Set(
			details.flatMap((detail) =>
				detail.flow.nodes
					.filter((node) => node.type === "end")
					.map((node) => node.id),
			),
		);
		return flowRoutes(
			details.map((detail) => routeRunOf(detail, ports.energy)),
			endNodes,
			hourIn(request.timeZone),
		);
	};

function routeRunOf(detail: RunDetail, energy: EnergyEstimates): RouteRun {
	return {
		id: detail.id,
		createdAt: detail.createdAt,
		endedAt: detail.endedAt,
		status: detail.status,
		costUsd: detail.costUsd,
		traversals: detail.traversals,
		steps: detail.steps,
		cleaner: detail.hour?.cleaner ?? null,
		wh: energy.of(detail.metrics)?.wh ?? null,
	};
}
