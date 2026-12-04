import type { Actor } from "../../contract";
import { ownEndedRuns, profileLeaves } from "../measures";
import type { DashboardRuns, EnergyEstimates } from "./ports";

const RUNS_READ = 30;

export type ProfileEnergyRead = ReturnType<typeof profileLeaves>;

export type ReadProfileEnergyPorts = {
	runs: DashboardRuns;
	energy: EnergyEstimates;
};

export const readProfileEnergy =
	(ports: ReadProfileEnergyPorts) =>
	async (
		actor: Actor,
		request: {
			spaceId: string;
			projectId: string;
			flowName: string;
			nodeId: string;
			profile: string;
		},
	): Promise<ProfileEnergyRead> => {
		const { spaceId, projectId, flowName, nodeId } = request;
		const recent = ownEndedRuns(
			flowName,
			await ports.runs.list(actor, { spaceId, projectId }),
		).slice(-RUNS_READ);
		const details = await Promise.allSettled(
			recent.map((run) => ports.runs.get(actor, { spaceId, runId: run.id })),
		);
		const steps = details.flatMap((result) => {
			if (result.status !== "fulfilled") return [];
			const run = result.value;
			const node = run.flow.nodes.find((one) => one.id === nodeId);
			const profile =
				node && "profile" in node ? node.profile?.profile : undefined;
			if (!profile) return [];
			return run.steps
				.filter((step) => step.nodeId === nodeId && step.endedAt !== null)
				.map((step) => ({
					profile,
					wh: ports.energy.of(step.metrics)?.wh ?? null,
					outcome: step.outcome,
				}));
		});
		return profileLeaves(steps, request.profile);
	};
