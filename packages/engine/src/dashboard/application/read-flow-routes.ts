import type { Actor } from "../../contract";
import type { RunSummary } from "../../read";
import { isUsualRun } from "../../run-status";
import {
	type FlowRoutes,
	flowRoutes,
	hourIn,
	ROUTE_RUNS,
	type RouteRun,
} from "../routes";
import type { DashboardRuns, EnergyEstimates } from "./ports";

type WalkedPath =
	Awaited<ReturnType<DashboardRuns["paths"]>> extends ReadonlyMap<
		string,
		infer Path
	>
		? Path
		: never;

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
		const paths = await ports.runs.paths(actor, {
			spaceId,
			runIds: ended.map((run) => run.id),
		});
		const walked = ended.flatMap((run) => {
			const path = paths.get(run.id);
			return path ? [{ run, path }] : [];
		});
		return flowRoutes(
			walked.map(({ run, path }) => routeRunOf(run, path, ports.energy)),
			new Set(walked.flatMap(({ path }) => path.endNodes)),
			hourIn(request.timeZone),
		);
	};

function routeRunOf(
	run: Pick<RunSummary, "id" | "createdAt">,
	path: WalkedPath,
	energy: EnergyEstimates,
): RouteRun {
	return {
		id: run.id,
		createdAt: run.createdAt,
		endedAt: path.endedAt,
		status: path.status,
		costUsd: path.costUsd,
		traversals: path.traversals,
		steps: path.steps,
		cleaner: path.cleaner,
		wh: energy.of(path.metrics)?.wh ?? null,
	};
}
