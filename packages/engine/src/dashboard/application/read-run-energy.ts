import type { Actor } from "../../contract";
import { ownEndedRuns, runEnergyPlace } from "../measures";
import type { DashboardRuns, EnergyEstimates } from "./ports";

export type RunEnergyRead = ReturnType<typeof runEnergyPlace>;

export type ReadRunEnergyPorts = {
	runs: DashboardRuns;
	energy: EnergyEstimates;
};

export const readRunEnergy =
	(ports: ReadRunEnergyPorts) =>
	async (
		actor: Actor,
		request: { spaceId: string; runId: string },
	): Promise<RunEnergyRead> => {
		const { spaceId, runId } = request;
		const run = await ports.runs.get(actor, { spaceId, runId });
		const energy = ports.energy.of(run.metrics);
		if (!run.flowName) return runEnergyPlace(energy, []);
		const all = await ports.runs.list(actor, {
			spaceId,
			projectId: run.projectId,
		});
		const finished = ownEndedRuns(
			run.flowName,
			all.map((other) => ({
				...other,
				energy: ports.energy.of(other.metrics),
			})),
		).filter((other) => other.status === "finished");
		return runEnergyPlace(
			energy,
			finished.map((other) => other.energy?.wh),
		);
	};
