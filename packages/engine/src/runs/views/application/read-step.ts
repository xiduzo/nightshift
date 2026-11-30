import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { StepDetail } from "../../../read";
import type { RunViews } from "./ports";

export type ReadStepPorts = {
	views: Pick<RunViews, "getStep">;
	openRun: Access["openRun"];
};

export type ReadStep = { runId: string; spaceId?: string; stepId: string };

export const readStep =
	(ports: ReadStepPorts) =>
	async (actor: Actor, request: ReadStep): Promise<StepDetail> => {
		const { stepId, ...which } = request;
		const { run } = await ports.openRun(actor, which);
		return ports.views.getStep(run, stepId);
	};
