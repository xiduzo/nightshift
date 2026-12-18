import type {
	AnswerCosts,
	DashboardFlows,
	DashboardProjects,
	DashboardRuns,
	EnergyEstimates,
} from "./application/ports";
import { readFlowChanges } from "./application/read-flow-changes";
import { readFlowRoutes } from "./application/read-flow-routes";
import { readNoteEffects } from "./application/read-note-effects";
import { readProfileEnergy } from "./application/read-profile-energy";
import { readProjectDashboard } from "./application/read-project-dashboard";
import { readRunEnergy } from "./application/read-run-energy";
import { readRunForecast } from "./application/read-run-forecast";
import { readSevereTurn } from "./application/read-severe-turn";
import { readSpaceSpend } from "./application/read-space-spend";
import { readSpacesDashboard } from "./application/read-spaces-dashboard";
import { keptDayStarts } from "./measures";

export type DashboardDeps = {
	runs: DashboardRuns;
	flows: DashboardFlows;
	projects: DashboardProjects;
	answerCosts: AnswerCosts;
	energy: EnergyEstimates;
};

export function wireDashboard(deps: DashboardDeps) {
	const days = keptDayStarts();
	return {
		readProjectDashboard: readProjectDashboard(deps, days),
		readSpacesDashboard: readSpacesDashboard(deps, days),
		readSpaceSpend: readSpaceSpend(deps, days),
		readFlowChanges: readFlowChanges(deps),
		readFlowRoutes: readFlowRoutes(deps),
		readNoteEffects: readNoteEffects(deps),
		readSevereTurn: readSevereTurn(deps),
		readRunEnergy: readRunEnergy(deps),
		readRunForecast: readRunForecast(deps),
		readProfileEnergy: readProfileEnergy(deps),
	};
}

export type Dashboard = ReturnType<typeof wireDashboard>;
