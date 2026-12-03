import type { Actor } from "../../contract";
import { turnedSevere, watchRunsOf } from "../measures";
import type { DashboardRuns } from "./ports";

export type SevereTurn = {
	projectId: string;
	flow: string;
	runId: string;
	signal: NonNullable<ReturnType<typeof turnedSevere>>;
};

export type ReadSevereTurnPorts = { runs: DashboardRuns };

export const readSevereTurn =
	(ports: ReadSevereTurnPorts) =>
	async (
		actor: Actor,
		request: { spaceId: string; runId: string; now: number },
	): Promise<SevereTurn | null> => {
		const { spaceId, runId, now } = request;
		const run = await ports.runs
			.get(actor, { spaceId, runId })
			.catch(() => null);
		if (!run?.flowName) return null;
		const runs = watchRunsOf(
			run.flowName,
			await ports.runs.list(actor, { spaceId, projectId: run.projectId }),
			now,
		);
		const signal = turnedSevere(runs, runId);
		return signal
			? { projectId: run.projectId, flow: run.flowName, runId, signal }
			: null;
	};
