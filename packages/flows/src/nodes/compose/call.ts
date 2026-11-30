import { z } from "zod";
import { type NodeCheck, nodeBase } from "../base";
import {
	checkCascade,
	isPersonTier,
	personTierSchema,
	personTierTexts,
	RETRY_CHOICES,
	tierBase,
	tierLabel,
} from "../cascade";
import {
	type BuiltInOutcome,
	type NodeDefinition,
	noEndedLabel,
	noOwnColors,
	noSecrets,
	type Position,
	takesNoValue,
} from "../definition";
import {
	calledFlowNameSchema,
	labelSchema,
	nameSchema,
	reservedOutcomes,
} from "../names";
import { placed, placedPlain } from "../profile";

const bindings = z.record(nameSchema, z.string());

export const jsonSourceSchema = z.object({
	kind: z.literal("json"),
	value: z.string().min(1),
});

export const commandSourceSchema = z.object({
	kind: z.literal("command"),
	command: z.string().min(1),
});

export const listSourceSchema = z.discriminatedUnion("kind", [
	jsonSourceSchema,
	commandSourceSchema,
]);
export type ListSource = z.infer<typeof listSourceSchema>;

export const callEachSchema = z.object({
	source: listSourceSchema,
	as: nameSchema.default("item"),
	branch: z.enum(["per-item", "shared"]).default("per-item"),
	haltOn: z.array(labelSchema).default(["halt"]),
	maxItems: z.number().int().positive().optional(),
});
export type CallEach = z.infer<typeof callEachSchema>;

export interface CallTier {
	label?: string;
	tries?: number;
	flow?: string;
	inputs?: Record<string, string>;
}

export const callTierSchema: z.ZodType<CallTier> = z.object({
	...tierBase,
	flow: calledFlowNameSchema.optional(),
	inputs: bindings.optional(),
});

export const callNodeSchema = z.object({
	...nodeBase,
	...placed,
	type: z.literal("call"),
	flow: calledFlowNameSchema,
	inputs: bindings.default({}),
	each: callEachSchema.optional(),
	cascade: z
		.array(z.union([personTierSchema, callTierSchema]))
		.min(1)
		.max(8)
		.optional(),
});
export type CallNode = z.infer<typeof callNodeSchema>;

export function calledFlowNames(node: CallNode): string[] {
	const names = [node.flow];
	for (const tier of node.cascade ?? []) {
		if (isPersonTier(tier) || tier.flow === undefined) continue;
		if (!names.includes(tier.flow)) names.push(tier.flow);
	}
	return names;
}
export type CallEachNode = CallNode & { each: CallEach };

export const callOutputFields = [
	"outcome",
	"ended",
	"end_message",
	"end_report",
	"visit",
] as const;

export const callEachOutputFields = [
	"outcome",
	"done_count",
	"failed_count",
	"blocked_count",
	"waiting_count",
	"summary",
	"results",
	"visit",
] as const;

export function checkCallNode(node: CallNode, check: NodeCheck): void {
	const each = node.each;
	if (each !== undefined) {
		switch (each.source.kind) {
			case "json":
				check.template(each.source.value, "source value");
				break;
			case "command":
				check.commandTemplate(each.source.command, "source command");
				break;
		}
		checkHaltOn(node.id, each, check);
	}
	for (const [name, value] of Object.entries(node.inputs)) {
		check.template(value, `input "${name}"`);
	}
	checkCallCascade(node, check);
}

function checkCallCascade(node: CallNode, check: NodeCheck): void {
	const tiers = node.cascade;
	if (tiers === undefined) return;
	if (node.each !== undefined) {
		check.error(
			`Subflow node "${node.id}" has a cascade and runs its flow for each element. A cascade climbs one run of a flow. Remove the cascade, or the list.`,
		);
		return;
	}
	checkCascade(node, { title: "Subflow", personChoices: RETRY_CHOICES }, check);
	tiers.forEach((tier, index) => {
		if (isPersonTier(tier)) return;
		const label = tierLabel(tier, index);
		for (const [name, value] of Object.entries(tier.inputs ?? {})) {
			check.template(value, `input "${name}" of the tier "${label}"`);
		}
	});
}

function checkHaltOn(nodeId: string, each: CallEach, check: NodeCheck): void {
	const reserved: readonly string[] = reservedOutcomes;
	for (const label of each.haltOn) {
		const parsed = labelSchema.safeParse(label);
		if (!parsed.success) {
			check.error(
				`Subflow node "${nodeId}" halts on "${label}", which is not a valid label: ${parsed.error.issues[0]?.message ?? "not allowed"}`,
			);
		} else if (reserved.includes(label)) {
			check.error(
				`Subflow node "${nodeId}" halts on "${label}", which is reserved. Do not use: ${reserved.join(", ")}.`,
			);
		}
	}
}

export function callNode(id: string, position: Position): CallNode {
	return { id, type: "call", position, flow: "", inputs: {} };
}

export const callDefinition = {
	type: "call",
	label: "Subflow",
	family: "compose",
	standsIn: true,
	outcomes: (node) =>
		node.each
			? (["done", "halted", "stopped"] satisfies BuiltInOutcome[])
			: (["pass", "fail", "stopped"] satisfies BuiltInOutcome[]),
	outcomeColor: noOwnColors,
	outputFields: callOutputFields,
	check: checkCallNode,
	texts: [
		{ at: "inputs{}" },
		{ at: "each.source.value" },
		{ at: "each.source.command", kind: "command" },
		{ at: "cascade[].inputs{}" },
		...personTierTexts,
	],
	plain: [...placedPlain, "cascade[].label"],
	secrets: noSecrets,
	endsFlow: (node, outcome) => outcome === "pass" || node.each !== undefined,
	endedLabel: noEndedLabel,
	touchesDevice: (node) => node.each?.source.kind === "command",
	typedOutputField: () => null,
	mainOutputField: (node) =>
		node.each !== undefined ? "results" : "end_message",
	newNodes: { call: { id: "call", takes: "nothing", create: callNode } },
	takeValue: takesNoValue,
	sample: {
		id: "each_task",
		type: "call",
		position: { x: 0, y: 0 },
		flow: "build-task",
		inputs: { check: "bun test" },
		each: {
			source: { kind: "json", value: "{{plan.data.tasks}}" },
			as: "item",
		},
	},
} satisfies NodeDefinition<CallNode, z.input<typeof callNodeSchema>>;
