import { foldRun, type ListFacts, type RunFlows } from "../../log";
import type { FlowCopies } from "../called-flows";
import {
	flowCopiesOf,
	type ListedFacts,
	listedFacts,
	NO_COPIES,
	needsFlowCopies,
	runFacts,
} from "./run-summary";

const LIST_FACTS_VERSION = 1;

export function listFactsOfRuns(): ListFacts {
	const parsed = new WeakMap<RunFlows, FlowCopies>();
	const copiesOf = (flows: RunFlows): FlowCopies => {
		const known = parsed.get(flows);
		if (known) return known;
		const copies = flowCopiesOf(flows);
		parsed.set(flows, copies);
		return copies;
	};
	return {
		version: LIST_FACTS_VERSION,
		async of(run, flows) {
			const facts = runFacts(run);
			const copies = needsFlowCopies(facts)
				? copiesOf(await flows())
				: NO_COPIES;
			return listedFacts(facts, () => copies);
		},
	};
}

export function noEventsFacts(): ListedFacts {
	return listedFacts(runFacts(foldRun([])), () => NO_COPIES);
}
