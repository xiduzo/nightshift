import type { RunLog } from "../../../log";
import type { MeasuredSteps } from "../../application/ports";

export function logMeasuredSteps(deps: {
	log: Pick<RunLog, "append">;
}): MeasuredSteps {
	return {
		async record({ runId, stepId, wh, kind, from, to }) {
			await deps.log.append({
				type: "StepEnergyMeasured",
				runId,
				stepId,
				payload: { wh, kind, from, to },
			});
		},
	};
}
