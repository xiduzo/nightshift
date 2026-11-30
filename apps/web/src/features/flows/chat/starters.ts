import type { Flow } from "@nightshift/flows";

export const STARTERS = [
	"Watch a topic and tell me what is new",
	"Find three options and let me pick one",
	"Summarize a web page every morning",
	"Run the tests and fix failures",
] as const;

export function isBlankFlow(flow: Pick<Flow, "nodes" | "edges">): boolean {
	return flow.edges.length === 0 && flow.nodes.length <= 1;
}
