import { type Flow, readFlow } from "../../../flow";
import { starterList } from "../../../starters";
import { type FlowAgent, flowAgents } from "./flow-agents";

export function starterAgents(): FlowAgent[] {
	const flows = starterList().flatMap((starter): Flow[] => {
		const { flow } = readFlow(starter.source);
		return flow ? [flow] : [];
	});
	return flowAgents(flows);
}
