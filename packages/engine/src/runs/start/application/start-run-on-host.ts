import { Refusal } from "@nightshift/refusal";
import type { StartRunInput } from "../../../contract";
import type { RunSummary } from "../../../read";
import { resolvePins } from "../domain/test-run";
import type { HostStarts, NewRuns } from "./ports";

export type StartRunOnHostPorts = {
	runs: Pick<NewRuns, "pinned">;
	hosts: HostStarts;
};

export type StartRunOnHost = {
	spaceId: string;
	input: StartRunInput;
};

const NOT_ARRIVED_YET =
	"The run started. It shows in the run list in a moment.";

export const startRunOnHost =
	(ports: StartRunOnHostPorts) =>
	async (request: StartRunOnHost): Promise<RunSummary> => {
		const { spaceId, input } = request;
		const test = await resolvePins(
			input.test,
			{ id: input.projectId, spaceId },
			(runId) => ports.runs.pinned(runId),
		);
		const start =
			test === null && input.test !== undefined
				? { ...input, test: undefined }
				: input;
		const { runId } = await ports.hosts.start({ ...start, spaceId });
		const summary = await ports.hosts.arrived({
			runId,
			spaceId,
			projectId: input.projectId,
		});
		if (summary) return summary;
		throw new Refusal("unavailable", NOT_ARRIVED_YET);
	};
