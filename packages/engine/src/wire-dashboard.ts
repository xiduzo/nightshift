import { wireDashboard } from "./dashboard";
import { energyOfRun } from "./energy";
import type { Engine } from "./engine";
import type { MoveFacts } from "./read";
import type { RunSettings } from "./settings";

export function wireEngineDashboard(deps: {
	space: Engine["space"];
	moveFacts(
		spaceId: string,
		runIds: readonly string[],
	): Promise<ReadonlyMap<string, MoveFacts>>;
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
			moveFacts: async (actor, { spaceId, runIds }) => {
				view(spaceId, actor);
				return deps.moveFacts(spaceId, runIds);
			},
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
			of: (metrics) => {
				const { energyFigures, modelSizes } = deps.settings();
				return energyOfRun(metrics, energyFigures, modelSizes);
			},
		},
	});
}
