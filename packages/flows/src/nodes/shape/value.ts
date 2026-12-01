import { z } from "zod";
import {
	type AttachmentSource,
	attachmentSourceSchema,
	choicesFieldProblem,
	formDataProblem,
} from "../ask";
import {
	isObjectSchema,
	jsonSchemaSchema,
	type NodeCheck,
	nodeBase,
	outputInferredSchema,
} from "../base";
import {
	ASK_TIER_CHOICES,
	checkCascade,
	checkGateTitle,
	checkModelTier,
	gateTitleSchema,
	isPersonTier,
	personTierSchema,
	personTierTexts,
	TIER_ERROR,
	tierBase,
	tierLabel,
} from "../cascade";
import {
	type BuiltInOutcome,
	endsOnPass,
	type NodeDefinition,
	noEndedLabel,
	noOwnColors,
	noSecrets,
	type Position,
} from "../definition";
import { checkGateBrief, gateBriefFields, gateBriefTexts } from "../gate";
import {
	checkModelAddress,
	checkNodeProfile,
	type DeciderName,
	deciderNameSchema,
	type ModelAddress,
	modelAddressPlain,
	modelAddressSchema,
	nodeProfilePlain,
	type ProfileRef,
	placed,
	placedPlain,
	profileFallbacksSchema,
	profileRefSchema,
} from "../profile";

const VALUE_DECIDER_NAMES = [
	"openrouter",
	"openai",
	"ollama",
	"compatible",
] as const;

export const FIRST_VALUE_DECIDER = VALUE_DECIDER_NAMES[0];

export const valueDeciderNameSchema = z.enum(VALUE_DECIDER_NAMES);
export type ValueDeciderName = z.infer<typeof valueDeciderNameSchema>;

export function canMakeValue(name: DeciderName): name is ValueDeciderName {
	return valueDeciderNameSchema.safeParse(name).success;
}

export const valueBySchema = z.enum(["rule", "model", "person"]);
export type ValueBy = z.infer<typeof valueBySchema>;

export interface ValueTier {
	label?: string;
	tries?: number;
	profile?: ProfileRef;
	decider?: DeciderName;
	model?: string;
	address?: ModelAddress;
	accept?: string;
}

export const valueTierSchema: z.ZodType<ValueTier> = z.object({
	...tierBase,
	profile: profileRefSchema.optional(),
	decider: deciderNameSchema.optional(),
	model: z.string().min(1).optional(),
	address: modelAddressSchema.optional(),
	accept: z.string().optional(),
});

export interface AskChoicesSource {
	from: string;
	field: string;
}

export const askChoicesSourceSchema: z.ZodType<AskChoicesSource> = z.object({
	from: z.string().min(1),
	field: z.string().min(1),
});

export interface AskDeadline {
	at?: string;
	minutes?: number;
}

export const askDeadlineSchema: z.ZodType<AskDeadline> = z.object({
	at: z.string().optional(),
	minutes: z.number().int().positive().optional(),
});

export const valueNodeSchema = z.object({
	...nodeBase,
	...placed,
	type: z.literal("value"),
	by: valueBySchema,
	output: jsonSchemaSchema,
	outputInferred: outputInferredSchema,
	expression: z.string().optional(),
	title: gateTitleSchema.optional(),
	prompt: z.string().optional(),
	choices: askChoicesSourceSchema.optional(),
	attachments: z.array(attachmentSourceSchema).max(20).optional(),
	deadline: askDeadlineSchema.optional(),
	default: z.json().optional(),
	...gateBriefFields,
	profile: profileRefSchema.optional(),
	fallbacks: profileFallbacksSchema.optional(),
	decider: deciderNameSchema.optional(),
	model: z.string().min(1).optional(),
	address: modelAddressSchema.optional(),
	cascade: z
		.array(z.union([personTierSchema, valueTierSchema], { error: TIER_ERROR }))
		.min(1)
		.max(8)
		.optional(),
});
export type ValueNode = z.infer<typeof valueNodeSchema>;

export function valueDecider(node: Pick<ValueNode, "decider">): DeciderName {
	return node.decider ?? "openrouter";
}

export const valueOutputFields = ["outcome", "data", "note", "visit"] as const;

export function checkValueNode(node: ValueNode, check: NodeCheck): void {
	checkMaker(node, check);
	checkAsk(node, check);
	checkModelAddress(node, "Value", check);
	checkValueCascade(node, check);
	if (node.prompt !== undefined) check.template(node.prompt, "prompt");
	checkGateTitle(node, "Value", check);
	checkGateBrief(
		node,
		{
			subject: `Value node "${node.id}"`,
			asks: node.by === "person",
			options: null,
			fix: "let a person make it",
		},
		check,
	);
}

function checkValueCascade(node: ValueNode, check: NodeCheck): void {
	const tiers = node.cascade;
	if (tiers === undefined) return;
	if (node.by !== "model") {
		check.error(
			`Value node "${node.id}" has a cascade, but ${node.by === "rule" ? "a rule" : "a person"} makes it. Only a model climbs a cascade. Remove the cascade, or let a model make it.`,
		);
		return;
	}
	const replaced = [
		node.profile !== undefined ? "a profile" : null,
		node.decider !== undefined ? "a decider" : null,
		node.model !== undefined ? "a model" : null,
	].filter((name) => name !== null);
	if (replaced.length > 0) {
		check.error(
			`Value node "${node.id}" has a cascade and ${replaced.join(" and ")}. The tiers of the cascade name the models. Remove ${replaced.length === 1 ? "it" : "them"} from the node.`,
		);
	}
	checkCascade(
		node,
		{ title: "Value", personChoices: ASK_TIER_CHOICES },
		check,
	);
	tiers.forEach((tier, index) => {
		if (isPersonTier(tier)) return;
		const label = tierLabel(tier, index);
		checkModelTier(node.id, tier, label, "Value", check);
		const decider =
			tier.decider ?? (tier.profile === undefined ? "openrouter" : undefined);
		if (decider !== undefined && !canMakeValue(decider)) {
			check.error(
				`The tier "${label}" of Value node "${node.id}" uses the decider "${decider}", which cannot make a value. Choose one of: ${valueDeciderNameSchema.options.join(", ")}.`,
			);
		}
		if (tier.accept !== undefined && tier.accept.trim() !== "") {
			check.dataRule(
				tier.accept,
				`The accept rule of the tier "${label}" of "${node.id}"`,
			);
		}
	});
}

function checkMaker(node: ValueNode, check: NodeCheck): void {
	if (!isObjectSchema(node.output)) {
		check.error(
			`The output schema of value node "${node.id}" must describe an object: give it "type": "object" or "properties".`,
		);
	}
	if (node.by === "model") {
		if (node.prompt === undefined || node.prompt.trim() === "") {
			check.error(`Value node "${node.id}" needs a prompt for the model.`);
		}
		const decider = valueDecider(node);
		const fromProfile =
			(node.profile !== undefined || node.cascade !== undefined) &&
			node.decider === undefined;
		checkNodeProfile(node, "Value", check);
		if (!fromProfile && !canMakeValue(decider)) {
			check.error(
				`Value node "${node.id}" uses the decider "${decider}", which cannot make a value. Choose one of: ${valueDeciderNameSchema.options.join(", ")}.`,
			);
		}
		return;
	}
	if (node.by === "person") {
		if (node.prompt === undefined || node.prompt.trim() === "") {
			check.error(
				`Value node "${node.id}" needs a prompt: the question the person answers.`,
			);
		}
		const modelFields = [
			node.profile !== undefined ? "a profile" : null,
			node.decider !== undefined ? "a decider" : null,
			node.model !== undefined ? "a model" : null,
		].filter((name) => name !== null);
		if (modelFields.length > 0) {
			check.error(
				`Value node "${node.id}" names ${modelFields.join(" and ")}, but a person makes it. Only a model reads ${modelFields.length === 1 ? "it" : "them"}. Remove ${modelFields.length === 1 ? "it" : "them"}, or let a model make it.`,
			);
		}
		return;
	}
	if (node.profile !== undefined) {
		check.error(
			`Value node "${node.id}" names a profile, but a rule makes it. Only a model reads a profile. Remove the profile, or let a model make it.`,
		);
	}
	const expression = node.expression ?? "";
	if (expression.trim() === "") {
		check.error(`Value node "${node.id}" needs an expression.`);
		return;
	}
	check.rule(expression, `The expression of "${node.id}"`);
}

const ASK_FIELDS = ["choices", "attachments", "deadline", "default"] as const;

function checkAsk(node: ValueNode, check: NodeCheck): void {
	if (node.by !== "person") {
		const set = ASK_FIELDS.filter((field) => node[field] !== undefined);
		if (set.length > 0) {
			check.error(
				`Value node "${node.id}" sets ${set.join(", ")}, but only a person reads ${set.length === 1 ? "it" : "them"}. Remove ${set.length === 1 ? "it" : "them"}, or let a person make it.`,
			);
		}
		return;
	}
	const { choices } = node;
	if (choices !== undefined) {
		check.template(choices.from, "choices");
		const problem = choicesFieldProblem(node.output, choices.field);
		if (problem === "missing") {
			check.error(
				`The choices of Value node "${node.id}" go to the field "${choices.field}", which the output schema does not have. Add it to the output schema, or name another field.`,
			);
		} else if (problem === "type") {
			check.error(
				`The choices of Value node "${node.id}" go to the field "${choices.field}", which is not text or a list of text. Give it "type": "string", or "type": "array" with string items.`,
			);
		}
	}
	(node.attachments ?? []).forEach((attachment, index) => {
		checkAttachment(node.id, attachment, index, check);
	});
	checkAskDeadline(node, check);
}

function checkAttachment(
	nodeId: string,
	attachment: AttachmentSource,
	index: number,
	check: NodeCheck,
): void {
	const path = attachment.path?.trim() ?? "";
	const url = attachment.url?.trim() ?? "";
	if ((path === "") === (url === "")) {
		check.error(
			`Attachment ${index + 1} of Value node "${nodeId}" needs a file path or a link. Give it one of the two.`,
		);
		return;
	}
	if (path !== "") check.template(path, "attachment path");
	if (url !== "") check.template(url, "attachment link");
}

function checkAskDeadline(node: ValueNode, check: NodeCheck): void {
	const { deadline } = node;
	if (deadline === undefined) {
		if (node.default !== undefined) {
			check.warning(
				`Value node "${node.id}" has a default but no deadline, so it never takes the default. Add a deadline, or remove the default.`,
			);
		}
		return;
	}
	const at = deadline.at?.trim() ?? "";
	if ((at === "") === (deadline.minutes === undefined)) {
		check.error(
			`The deadline of Value node "${node.id}" needs a time or a number of minutes. Give it one of the two.`,
		);
	}
	if (at !== "") check.template(at, "deadline");
	if (node.default === undefined) {
		check.error(
			`Value node "${node.id}" has a deadline but no default. Give it the data it takes when nobody answers.`,
		);
		return;
	}
	const problem = formDataProblem(node.output, node.default);
	if (problem !== null) {
		check.error(
			`The default of Value node "${node.id}" does not match the output schema: ${problem}`,
		);
	}
}

export function valueNode(id: string, position: Position): ValueNode {
	return {
		id,
		type: "value",
		position,
		by: "rule",
		expression: "",
		output: { type: "object" },
	};
}

export const valueDefinition = {
	type: "value",
	label: "Value",
	family: "shape",
	standsIn: true,
	outcomes: () => ["pass", "fail"] satisfies BuiltInOutcome[],
	outcomeColor: noOwnColors,
	outputFields: valueOutputFields,
	check: checkValueNode,
	texts: [
		{ at: "prompt" },
		...gateBriefTexts,
		{ at: "expression", kind: "rule" },
		{ at: "title" },
		{ at: "choices.from" },
		{ at: "attachments[].path" },
		{ at: "attachments[].url" },
		{ at: "deadline.at" },
		...personTierTexts,
	],
	plain: [
		...placedPlain,
		...nodeProfilePlain,
		...modelAddressPlain,
		"model",
		"choices.field",
		"attachments[].label",
		"default",
		"cascade[].label",
		"cascade[].model",
		"cascade[].profile.device",
		"cascade[].profile.profile",
		"cascade[].address.baseUrl",
		"cascade[].address.headers{}",
		"cascade[].accept",
	],
	secrets: noSecrets,
	endsFlow: endsOnPass,
	endedLabel: noEndedLabel,
	touchesDevice: (node) => node.by === "model",
	typedOutputField: () => "data",
	mainOutputField: () => "data",
	newNodes: { value: { id: "value", takes: "value", create: valueNode } },
	takeValue: (node, value) =>
		node.by === "rule" ? { ...node, expression: value.path } : node,
	sample: {
		id: "small",
		type: "value",
		position: { x: 0, y: 0 },
		by: "rule",
		output: {
			type: "object",
			properties: { tasks: { type: "array" } },
		},
		expression: '{ "tasks": plan.data.tasks[size = "small"] }',
	},
} satisfies NodeDefinition<ValueNode, z.input<typeof valueNodeSchema>>;
