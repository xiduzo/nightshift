import { wireDashboard } from "./dashboard";
import { runEnergy } from "./energy";
import type { Engine } from "./engine";
import type { RunSettings } from "./settings";

export function wireEngineDashboard(deps: {
	space: Engine["space"];
	settings(): RunSettings;
}) {
	const view = deps.space;
	return wireDashboard({
		runs: {
			list: (actor, { spaceId, projectId }) =>
				projectId === undefined
					? view(spaceId, actor).listRuns()
					: view(spaceId, actor).listRuns({ projectId }),
			get: (actor, { spaceId, runId }) => view(spaceId, actor).getRun(runId),
		},
		flows: {
			list: (actor, { spaceId, projectId }) =>
				view(spaceId, actor).flows.list(projectId),
			revisions: (actor, { spaceId, projectId, name }) =>
				view(spaceId, actor).flows.revisions(projectId, name),
		},
		projects: {
			list: (actor, { spaceId }) => view(spaceId, actor).listProjects(),
		},
		answerCosts: {
			list: (actor, { spaceId, since }) =>
				view(spaceId, actor).listAnswerCosts(since),
		},
		energy: {
			of: ({ models, computer }) => {
				const { energyFigures, modelSizes } = deps.settings();
				const estimate = runEnergy(models, energyFigures, modelSizes);
				if (!computer) return estimate && { ...estimate, measuredWh: 0 };
				if (models && !estimate) return null;
				return {
					wh: (estimate?.wh ?? 0) + computer.wh,
					measuredWh: computer.kind === "measured" ? computer.wh : 0,
				};
			},
		},
	});
}
