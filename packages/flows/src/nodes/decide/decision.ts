import { z } from "zod";
import { type NodeCheck, nodeBase } from "../base";
import {
	checkCascade,
	checkGateTitle,
	checkModelTier,
	gateDeadlineSchema,
	gateTitleSchema,
	isPersonTier,
	personTierSchema,
	personTierTexts,
	probabilityProblem,
	TIER_ERROR,
	tierBase,
	tierLabel,
} from "../cascade";
import {
	checkOptions,
	decisionOption,
	type NodeDefinition,
	noSecrets,
	type Position,
} from "../definition";
import {
	checkGateBrief,
	gateBriefFields,
	gateBriefTexts,
	gateRecommendField,
	gateRecommendTexts,
} from "../gate";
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

export const decidedBySchema = z.enum(["person", "rule", "model"]);
export type DecidedBy = z.infer<typeof decidedBySchema>;

export interface DecisionTier {
	label?: string;
	tries?: number;
	profile?: ProfileRef;
	decider?: DeciderName;
	model?: string;
	address?: ModelAddress;
	minConfidence?: number;
}

export const decisionTierSchema: z.ZodType<DecisionTier> = z.object({
	...tierBase,
	profile: profileRefSchema.optional(),
	decider: deciderNameSchema.optional(),
	model: z.string().min(1).optional(),
	address: modelAddressSchema.optional(),
	minConfidence: z.number().min(0).max(1).optional(),
});

export const decisionNodeSchema = z.object({
	...nodeBase,
	...placed,
	type: z.literal("decision"),
	title: gateTitleSchema.optional(),
	prompt: z.string(),
	options: z.array(decisionOption).min(1),
	by: decidedBySchema,
	profile: profileRefSchema.optional(),
	fallbacks: profileFallbacksSchema.optional(),
	decider: deciderNameSchema.optional(),
	model: z.string().min(1).optional(),
	address: modelAddressSchema.optional(),
	lockScreen: z.boolean().optional(),
	deadline: gateDeadlineSchema.optional(),
	...gateBriefFields,
	...gateRecommendField,
	cascade: z
		.array(
			z.union([personTierSchema, decisionTierSchema], { error: TIER_ERROR }),
		)
		.min(1)
		.max(8)
		.optional(),
});
export type DecisionNode = z.infer<typeof decisionNodeSchema>;

export function decisionDecider(
	node: Pick<DecisionNode, "decider">,
): DeciderName {
	return node.decider ?? "typesafe";
}

export const decisionOutputFields = ["outcome", "note", "visit"] as const;

export const confidenceField = "confidence";

const pickerWords: Record<DecisionNode["by"], string> = {
	person: "you pick",
	rule: "the rule picks",
	model: "the model picks",
};

export function checkDecisionNode(node: DecisionNode, check: NodeCheck): void {
	checkOptions(
		node.id,
		node.options.map((option) => option.name),
		{ title: "Decision", kind: "option", picker: pickerWords[node.by] },
		() => false,
		check,
	);
	checkDecidedBy(node, check);
	checkDeadline(node, check);
	checkDecisionCascade(node, check);
	checkModelAddress(node, "Decision", check);
	if (node.profile !== undefined && node.by !== "model") {
		check.error(
			`Decision node "${node.id}" names a profile, but ${node.by === "person" ? "you decide" : "a rule decides"} it. Only a model reads a profile. Remove the profile, or let a model decide.`,
		);
	} else {
		checkNodeProfile(node, "Decision", check);
	}
	check.template(node.prompt, "prompt");
	checkGateTitle(node, "Decision", check);
	checkDecisionBrief(node, check);
}

function checkDecisionBrief(node: DecisionNode, check: NodeCheck): void {
	const options = node.options.map((option) => option.name);
	checkGateBrief(
		node,
		{
			subject: `Decision node "${node.id}"`,
			asks: node.by === "person",
			options,
			fix: "let a person decide",
		},
		check,
	);
	const personTier = (node.cascade ?? []).some((tier) => isPersonTier(tier));
	const read = node.by === "person" || (node.by === "model" && personTier);
	for (const option of node.options) {
		if (option.impact === undefined) continue;
		if (!read) {
			check.error(
				`Decision node "${node.id}" gives an impact on the option "${option.name}", but a person does not answer it. Only a person reads the impact. Remove it, or let a person decide.`,
			);
			return;
		}
		check.template(option.impact, `impact of "${option.name}"`);
	}
}

function checkDecisionCascade(node: DecisionNode, check: NodeCheck): void {
	const tiers = node.cascade;
	if (tiers === undefined) return;
	if (node.by !== "model") {
		check.error(
			`Decision node "${node.id}" has a cascade, but ${node.by === "person" ? "you decide" : "a rule decides"} it. Only a model climbs a cascade. Remove the cascade, or let a model decide.`,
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
			`Decision node "${node.id}" has a cascade and ${replaced.join(" and ")}. The tiers of the cascade name the models. Remove ${replaced.length === 1 ? "it" : "them"} from the node.`,
		);
	}
	if (node.options.some((option) => option.name === "fail")) {
		check.error(
			`Decision node "${node.id}" has a cascade and an option named "fail". A cascade that does not hold ends on fail. Rename the option.`,
		);
	}
	const options = node.options.map((option) => option.name);
	checkCascade(
		node,
		{ title: "Decision", personChoices: options, recommendOptions: options },
		check,
	);
	const lastModel = tiers.findLastIndex((tier) => !isPersonTier(tier));
	tiers.forEach((tier, index) => {
		if (isPersonTier(tier)) return;
		const label = tierLabel(tier, index);
		checkModelTier(node.id, tier, label, "Decision", check);
		const problem = probabilityProblem({
			nodeId: node.id,
			label,
			decider:
				tier.decider ?? (tier.profile === undefined ? "typesafe" : undefined),
			minConfidence: tier.minConfidence,
			lastModelTier: index === lastModel,
		});
		if (problem !== null) check.error(problem);
	});
}

function checkDeadline(node: DecisionNode, check: NodeCheck): void {
	const deadline = node.deadline;
	if (deadline === undefined) return;
	if (node.by !== "person") {
		check.error(
			`Decision node "${node.id}" has a deadline, but ${node.by === "rule" ? "a rule" : "a model"} decides it. Only a Gate waits for an answer. Remove the deadline, or let a person decide.`,
		);
		return;
	}
	const at = deadline.at?.trim() ?? "";
	if ((at === "") === (deadline.minutes === undefined)) {
		check.error(
			`The deadline of Gate "${node.id}" needs a time or a number of minutes. Give it one of the two.`,
		);
	}
	if (at !== "") check.template(at, "deadline");
	if (!node.options.some((option) => option.name === deadline.choose)) {
		check.error(
			`The deadline of Gate "${node.id}" chooses "${deadline.choose}", which is not one of its options. Choose one of: ${node.options.map((option) => option.name).join(", ")}.`,
		);
	}
}

function checkDecidedBy(node: DecisionNode, check: NodeCheck): void {
	const ruled = node.options.filter(
		(option) => option.when !== undefined && option.when.trim() !== "",
	);
	if (node.lockScreen === true && node.by !== "person") {
		check.error(
			`${node.by === "rule" ? "A rule" : "A model"} decides Decision node "${node.id}". Only a person can answer from the lock screen. Turn off "Can be answered from the lock screen", or let a person decide.`,
		);
	} else if (node.lockScreen === true && node.options.length !== 2) {
		check.error(
			`You can answer Decision node "${node.id}" from the lock screen, but it has ${node.options.length} ${node.options.length === 1 ? "option" : "options"}. The lock screen shows only Approve and Reject, for the first and the second option. Give it two options, or turn off "Can be answered from the lock screen".`,
		);
	}
	if (node.by !== "rule") {
		if (node.prompt.trim() === "") {
			check.error(
				node.by === "person"
					? `Decision node "${node.id}" needs a question for you to answer.`
					: `Decision node "${node.id}" needs a prompt for the model.`,
			);
		}
		if (ruled.length > 0) {
			check.error(
				`Decision node "${node.id}" has a rule on "${ruled[0]?.name}", but ${node.by === "person" ? "you decide" : "a model decides"} it. Remove the rule, or let a rule decide.`,
			);
		}
		return;
	}
	const defaults = node.options.filter((option) => !ruled.includes(option));
	if (defaults.length > 1) {
		check.error(
			`Decision node "${node.id}" has ${defaults.length} options without a rule (${defaults.map((o) => `"${o.name}"`).join(", ")}). Give all but one a rule: the one without is the default.`,
		);
	} else if (defaults.length === 1 && node.options.at(-1) !== defaults[0]) {
		check.warning(
			`Decision node "${node.id}": the option "${defaults[0]?.name}" has no rule, so it always matches. Put it last, or the run never picks the options after it.`,
		);
	}
	for (const option of ruled) {
		check.rule(
			option.when ?? "",
			`The rule of option "${option.name}" of "${node.id}"`,
		);
	}
}

export function decisionNode(id: string, position: Position): DecisionNode {
	return {
		id,
		type: "decision",
		position,
		prompt: "",
		options: [{ name: "yes" }, { name: "no" }],
		by: "rule",
	};
}

function gateNode(id: string, position: Position): DecisionNode {
	return {
		id,
		type: "decision",
		position,
		prompt: "",
		options: [{ name: "yes" }, { name: "no" }],
		by: "person",
	};
}

export const decisionDefinition = {
	type: "decision",
	label: "Decision",
	family: "decide",
	standsIn: true,
	outcomes: (node) => {
		const options = node.options.map((option) => option.name);
		const fails =
			node.cascade !== undefined &&
			!node.cascade.some((tier) => isPersonTier(tier));
		return fails ? [...options, "fail"] : options;
	},
	outcomeColor: (node, outcome) =>
		node.options.find((option) => option.name === outcome)?.color,
	outputFields: decisionOutputFields,
	check: checkDecisionNode,
	texts: [
		{ at: "prompt" },
		{ at: "deadline.at" },
		...gateBriefTexts,
		...gateRecommendTexts,
		{ at: "options[].impact" },
		{ at: "options[].when", kind: "rule" },
		{ at: "title" },
		...personTierTexts,
	],
	plain: [
		...placedPlain,
		...nodeProfilePlain,
		...modelAddressPlain,
		"model",
		"options[].description",
		"cascade[].label",
		"cascade[].model",
		"cascade[].profile.device",
		"cascade[].profile.profile",
		"cascade[].address.baseUrl",
		"cascade[].address.headers{}",
	],
	secrets: noSecrets,
	endsFlow: (node, outcome) =>
		node.options.some((option) => option.name === outcome),
	endedLabel: (_node, outcome) => outcome,
	touchesDevice: (node) => node.by === "model",
	typedOutputField: () => null,
	mainOutputField: () => "note",
	newNodes: {
		decision: { id: "decide", takes: "nothing", create: decisionNode },
		gate: { id: "gate", takes: "nothing", create: gateNode },
		branch: { id: "branch", takes: "value", create: decisionNode },
	},
	takeValue: (node, value) =>
		node.by === "rule"
			? {
					...node,
					options: node.options.map((option, index) =>
						index === 0 ? { ...option, when: value.path } : option,
					),
				}
			: node,
	sample: {
		id: "approve",
		type: "decision",
		position: { x: 0, y: 0 },
		by: "person",
		prompt: "Send the offer to {{lead}}?",
		options: [{ name: "yes" }, { name: "no" }],
	},
} satisfies NodeDefinition<DecisionNode, z.input<typeof decisionNodeSchema>>;
