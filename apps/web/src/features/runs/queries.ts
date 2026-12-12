import { createDashboardQueries, createRunQueries } from "@nightshift/client";

import { orpc } from "@/shared/api";

export const runQueries = createRunQueries(orpc);

const dashboard = createDashboardQueries(orpc);

export const runEnergyQueries = {
	energy: dashboard.runEnergy,
	forecast: dashboard.runForecast,
};

export const runMutations = {
	start: orpc.runs.start.mutationOptions,
	startAgain: orpc.runs.startAgain.mutationOptions,
	hold: orpc.runs.hold.mutationOptions,
	startHeldNow: orpc.runs.startHeldNow.mutationOptions,
	cancelHeld: orpc.runs.cancelHeld.mutationOptions,
	stop: orpc.runs.stop.mutationOptions,
	resume: orpc.runs.resume.mutationOptions,
	signal: orpc.runs.signal.mutationOptions,
	restartStep: orpc.runs.restartStep.mutationOptions,
	rerun: orpc.runs.rerun.mutationOptions,
	move: orpc.runs.move.mutationOptions,
	releaseLease: orpc.runs.releaseLease.mutationOptions,
	useful: orpc.runs.useful.mutationOptions,
	takeOver: orpc.runs.takeOver.mutationOptions,
};
