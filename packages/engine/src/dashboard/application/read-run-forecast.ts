import type { Actor } from "../../contract";
import type { RunDetail } from "../../read";
import {
	FORECAST_RUNS,
	type ForecastRun,
	type RunForecast,
	runForecast,
} from "../forecast";
import type { DashboardFlows, DashboardRuns } from "./ports";

export type ReadRunForecastPorts = {
	runs: DashboardRuns;
	flows: DashboardFlows;
};

export const readRunForecast =
	(ports: ReadRunForecastPorts) =>
	async (
		actor: Actor,
		request: { spaceId: string; runId: string },
	): Promise<RunForecast | null> => {
		const { spaceId, runId } = request;
		const run = await ports.runs.get(actor, { spaceId, runId });
		if (run.endedAt !== null) return null;
		const flowName = run.flowName;
		if (!flowName) return runForecast(run, run.flow, [], null);
		const all = await ports.runs.list(actor, {
			spaceId,
			projectId: run.projectId,
		});
		const earlier = all
			.filter(
				(other) =>
					other.flowName === flowName &&
					other.status === "finished" &&
					other.endedAt !== null &&
					other.id !== run.id &&
					other.test === undefined &&
					(other.keptFrom?.steps.length ?? 0) === 0 &&
					other.createdAt < run.createdAt,
			)
			.sort((a, b) => b.createdAt - a.createdAt)
			.slice(0, FORECAST_RUNS);
		const [details, revisions] = await Promise.all([
			Promise.all(
				earlier.map((other) =>
					ports.runs.get(actor, { spaceId, runId: other.id }),
				),
			),
			ports.flows.revisions(actor, {
				spaceId,
				projectId: run.projectId,
				name: flowName,
			}),
		]);
		const revisionAt =
			revisions.find((revision) => revision.id === run.flowRevision)?.at ??
			null;
		return runForecast(
			run,
			run.flow,
			details.map((detail) => forecastRunOf(detail, run.flowRevision)),
			revisionAt,
		);
	};

function forecastRunOf(
	detail: RunDetail,
	revision: string | null,
): ForecastRun {
	return {
		createdAt: detail.createdAt,
		endedAt: detail.endedAt ?? detail.lastActivityAt,
		sameFlow: revision !== null && detail.flowRevision === revision,
		steps: detail.steps,
	};
}
