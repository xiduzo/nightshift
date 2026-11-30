import { z } from "zod";
import { nodeBase } from "../base";
import {
	type BuiltInOutcome,
	type NodeDefinition,
	noEndedLabel,
	noOwnColors,
	noSecrets,
	type Position,
	takesNoValue,
} from "../definition";

export const joinWaitSchema = z.enum(["all", "first"]);
export type JoinWait = z.infer<typeof joinWaitSchema>;

export const joinNodeSchema = z.object({
	...nodeBase,
	type: z.literal("join"),
	wait: joinWaitSchema.default("all"),
});
export type JoinNode = z.infer<typeof joinNodeSchema>;

export const joinOutputFields = ["outcome", "data", "visit"] as const;

export function joinNode(id: string, position: Position): JoinNode {
	return { id, type: "join", position, wait: "all" };
}

export const joinDefinition = {
	type: "join",
	label: "Join",
	family: "compose",
	standsIn: false,
	outcomes: () => ["done"] satisfies BuiltInOutcome[],
	outcomeColor: noOwnColors,
	outputFields: joinOutputFields,
	check: () => {},
	texts: [],
	plain: [],
	secrets: noSecrets,
	endsFlow: (_node, outcome) => outcome === "done",
	endedLabel: noEndedLabel,
	touchesDevice: () => false,
	typedOutputField: () => null,
	mainOutputField: () => "data",
	newNodes: { join: { id: "join", takes: "nothing", create: joinNode } },
	takeValue: takesNoValue,
	sample: {
		id: "reviewed",
		type: "join",
		position: { x: 0, y: 0 },
		wait: "all",
	},
} satisfies NodeDefinition<JoinNode, z.input<typeof joinNodeSchema>>;
