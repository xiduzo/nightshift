import type { Actor } from "../../contract";
import { summarizeDashboard } from "../measures";
import type {
	DashboardProjects,
	DashboardRuns,
	EnergyEstimates,
} from "./ports";
import type { DashboardSummary } from "./read-project-dashboard";

export type ReadSpacesDashboardPorts = {
	runs: Pick<DashboardRuns, "list">;
	energy: EnergyEstimates;
	projects: DashboardProjects;
};

export const readSpacesDashboard =
	(ports: ReadSpacesDashboardPorts) =>
	async (
		actor: Actor,
		request: { spaceIds: readonly string[]; now: number; timeZone: string },
	): Promise<DashboardSummary> => {
		const { spaceIds, now, timeZone } = request;
		const [runs, projects] = await Promise.all([
			Promise.all(
				spaceIds.map((spaceId) => ports.runs.list(actor, { spaceId })),
			),
			Promise.all(
				spaceIds.map((spaceId) => ports.projects.list(actor, { spaceId })),
			),
		]);
		const projectNames = new Map(
			projects.flat().map((project) => [project.id, project.name]),
		);
		return summarizeDashboard(
			runs.flat().map((run) => ({
				...run,
				energy: ports.energy.of(run.metrics.models),
			})),
			{
				now,
				timeZone,
				scope: { kind: "all", projectNames },
			},
		);
	};
