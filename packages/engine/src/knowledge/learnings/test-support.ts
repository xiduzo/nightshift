import type { FlowSources, LearningScope } from "@nightshift/flows";

/**
 * What the tests of knowledge/learnings share: the flows of a project that
 * a scope of a note can name. Test code: production code never imports
 * this file.
 */

const node = (id: string, extra: object) => ({
	id,
	position: { x: 0, y: 0 },
	...extra,
});

/**
 * The flows of a project: `nightly` with the nodes `check` and `review`,
 * and `review` is a Subflow of `fixes`, which has the node `fix`.
 */
export const PROJECT_FLOWS: FlowSources = {
	nightly: {
		json: {
			version: 9,
			start: "check",
			nodes: [
				node("check", { type: "command", command: "true" }),
				node("review", { type: "call", flow: "fixes" }),
			],
			edges: [],
		},
	},
	fixes: {
		json: {
			version: 9,
			start: "fix",
			nodes: [node("fix", { type: "command", command: "true" })],
			edges: [],
		},
	},
};

/** The flow `nightly`. */
export const OF_FLOW: LearningScope = { kind: "flow", flow: "nightly" };
/** The node `fix`, in the Subflow `review` of `nightly`. */
export const OF_NODE: LearningScope = {
	kind: "node",
	flow: "nightly",
	node: "review/fix",
};
