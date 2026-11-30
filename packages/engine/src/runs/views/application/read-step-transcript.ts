import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import type { StepTranscript } from "../../../read";
import type { RunViews } from "./ports";

export type ReadStepTranscriptPorts = {
	views: Pick<RunViews, "stepTranscript">;
	openRun: Access["openRun"];
};

export type ReadStepTranscript = {
	runId: string;
	spaceId?: string;
	stepId: string;
	signal: AbortSignal;
};

export const readStepTranscript =
	(ports: ReadStepTranscriptPorts) =>
	async (
		actor: Actor,
		request: ReadStepTranscript,
	): Promise<StepTranscript> => {
		const { stepId, signal, ...which } = request;
		const { run } = await ports.openRun(actor, which);
		return ports.views.stepTranscript(run, stepId, signal);
	};
