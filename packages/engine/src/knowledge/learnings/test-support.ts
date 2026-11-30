import type { FlowSources, LearningScope } from "@nightshift/flows";

const node = (id: string, extra: object) => ({
	id,
	position: { x: 0, y: 0 },
	...extra,
});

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

export const OF_FLOW: LearningScope = { kind: "flow", flow: "nightly" };
export const OF_NODE: LearningScope = {
	kind: "node",
	flow: "nightly",
	node: "review/fix",
};
