import { z } from "zod";
import {
	jsonSchemaSchema,
	type NodeCheck,
	nodeBase,
	outputInferredSchema,
} from "../base";
import {
	type BuiltInOutcome,
	endsOnPass,
	type NodeDefinition,
	noEndedLabel,
	noOwnColors,
	noSecrets,
	type Position,
	takesNoValue,
} from "../definition";
import { nameSchema } from "../names";
import { placed, placedPlain } from "../profile";

export const toolNodeSchema = z.object({
	...nodeBase,
	...placed,
	type: z.literal("tool"),
	connection: nameSchema,
	tool: z.string().min(1),
	arguments: z.record(z.string(), z.string()).default({}),
	output: jsonSchemaSchema.optional(),
	outputInferred: outputInferredSchema,
});
export type ToolNode = z.infer<typeof toolNodeSchema>;

export const toolOutputFields = ["outcome", "data", "text", "visit"] as const;

export function checkToolNode(node: ToolNode, check: NodeCheck): void {
	if (node.tool.trim() === "") {
		check.error(`Tool node "${node.id}" needs the name of a tool.`);
	}
	for (const [name, value] of Object.entries(node.arguments)) {
		check.template(value, `argument "${name}"`);
	}
}

export function toolNode(id: string, position: Position): ToolNode {
	return {
		id,
		type: "tool",
		position,
		connection: "",
		tool: "",
		arguments: {},
	};
}

export const toolDefinition = {
	type: "tool",
	label: "Tool",
	family: "do",
	standsIn: true,
	outcomes: () => ["pass", "fail"] satisfies BuiltInOutcome[],
	outcomeColor: noOwnColors,
	outputFields: toolOutputFields,
	check: checkToolNode,
	texts: [{ at: "arguments{}" }],
	plain: [...placedPlain, "tool"],
	secrets: noSecrets,
	endsFlow: endsOnPass,
	endedLabel: noEndedLabel,
	touchesDevice: () => true,
	typedOutputField: () => "data",
	mainOutputField: () => "data",
	newNodes: { tool: { id: "tool", takes: "nothing", create: toolNode } },
	takeValue: takesNoValue,
	sample: {
		id: "ticket",
		type: "tool",
		position: { x: 0, y: 0 },
		connection: "jira",
		tool: "getIssue",
		arguments: { key: "{{issue}}" },
	},
} satisfies NodeDefinition<ToolNode, z.input<typeof toolNodeSchema>>;
