import type { FlowListItem } from "./types";

export function canStart(
	flow: Pick<FlowListItem, "nodeCount" | "errorCount">,
): boolean {
	return flow.nodeCount !== null && flow.errorCount === 0;
}
