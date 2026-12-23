import type { Actor } from "../../contract";
import type { RunSummary } from "../../read";
import { isUsualRun } from "../../run-status";
import {
	FORECAST_RUNS,
	type ForecastRun,
	type RunForecast,
	runForecast,
} from "../forecast";
import type { RunPath } from "../routes";
import type { DashboardFlows, DashboardRuns } from "./ports";

const FIRST_PAGE = 100;
const PAGE_GROWTH = 4;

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
		const earlier: RunSummary[] = [];
		let before = { createdAt: run.createdAt, id: run.id };
		let limit = FIRST_PAGE;
		while (earlier.length < FORECAST_RUNS) {
			const page = await ports.runs.finishedBefore(actor, {
				spaceId,
				projectId: run.projectId,
				before,
				limit,
			});
			for (const other of page) {
				if (
					earlier.length < FORECAST_RUNS &&
					other.flowName === flowName &&
					other.endedAt !== null &&
					isUsualRun(other) &&
					other.createdAt < run.createdAt
				) {
					earlier.push(other);
				}
			}
			const last = page.at(-1);
			if (!last || page.length < limit) break;
			before = { createdAt: last.createdAt, id: last.id };
			limit *= PAGE_GROWTH;
		}
		const [paths, revisions] = await Promise.all([
			ports.runs.paths(actor, {
				spaceId,
				runIds: earlier.map((other) => other.id),
			}),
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
			earlier.flatMap((other) => {
				const path = paths.get(other.id);
				return path ? [forecastRunOf(other, path, run.flowRevision)] : [];
			}),
			revisionAt,
		);
	};

function forecastRunOf(
	run: Pick<RunSummary, "createdAt">,
	path: Pick<
		RunPath<unknown>,
		"endedAt" | "lastActivityAt" | "flowRevision" | "steps"
	>,
	revision: string | null,
): ForecastRun {
	return {
		createdAt: run.createdAt,
		endedAt: path.endedAt ?? path.lastActivityAt,
		sameFlow: revision !== null && path.flowRevision === revision,
		steps: path.steps,
	};
}
