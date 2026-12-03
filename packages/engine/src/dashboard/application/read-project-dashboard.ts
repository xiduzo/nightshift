import type { Actor } from "../../contract";
import type { RunSummary } from "../../read";
import { type DashboardSummaryOf, summarizeDashboard } from "../measures";
import type { DashboardFlows, DashboardRuns, EnergyEstimates } from "./ports";

export type DashboardSummary = DashboardSummaryOf<RunSummary>;

export type ReadProjectDashboardPorts = {
	runs: Pick<DashboardRuns, "list">;
	energy: EnergyEstimates;
	flows: Pick<DashboardFlows, "list">;
};

export const readProjectDashboard =
	(ports: ReadProjectDashboardPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			now: number;
			timeZone: string;
		},
	): Promise<DashboardSummary> => {
		const { spaceId, projectId, now, timeZone } = request;
		const [runs, flows] = await Promise.all([
			ports.runs.list(actor, { spaceId, projectId }),
			ports.flows.list(actor, { spaceId, projectId }),
		]);
		return summarizeDashboard(
			runs.map((run) => ({
				...run,
				energy: ports.energy.of(run.metrics.models),
			})),
			{
				now,
				timeZone,
				scope: { kind: "project", flows: flows.map((flow) => flow.name) },
			},
		);
	};
