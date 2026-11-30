import { useMemo } from "react";

import { useInbox } from "../inbox";
import { type NeedsItem, needsItems } from "./queue";
import { useStoppedRuns } from "./stopped-runs";

export function useNeedsYou(subscribed = true) {
	const gates = useInbox(subscribed);
	const stopped = useStoppedRuns(subscribed);
	const items: NeedsItem[] = useMemo(
		() =>
			needsItems({
				gates: gates.data,
				runs: stopped.runs,
			}),
		[gates.data, stopped.runs],
	);
	const refetch = () => Promise.all([gates.refetch(), stopped.refetch()]);
	return {
		items,
		gatesError: gates.error,
		runsError: stopped.error,
		loading: gates.data === undefined && !gates.error,
		refetch,
	};
}

export function useNeedsCount(): number {
	return useNeedsYou(true).items.length;
}
