import { z } from "zod";
import type { NodeCheck, NodeText } from "../base";
import {
	checkGateBrief,
	type GateRecommend,
	gateBriefFields,
	gateBriefTexts,
	gateRecommendField,
	gateRecommendTexts,
} from "../gate";
import { labelSchema } from "../names";
import {
	type DeciderName,
	deciderAddress,
	deciderMeasuresProbability,
	type ModelAddress,
	type ProfileRef,
} from "../profile";

export const GATE_TITLE_MAX = 80;

export const gateTitleSchema = z
	.string()
	.trim()
	.min(1)
	.max(GATE_TITLE_MAX)
	.regex(/^[^\n]*$/, "A title is one line.");

export const gateDeadlineSchema = z.object({
	at: z.string().optional(),
	minutes: z.number().int().positive().optional(),
	choose: labelSchema,
});
export type GateDeadline = z.infer<typeof gateDeadlineSchema>;

export const tierBase = {
	label: z.string().trim().min(1).max(40).optional(),
	tries: z.number().int().min(1).max(10).optional(),
};

export const TIER_ERROR =
	"Night Shift cannot read this tier. Check its fields, and pick its profile again.";

export interface PersonTier {
	person: true;
	label?: string;
	deadline?: GateDeadline;
	urgency?: string;
	situation?: string;
	background?: string;
	recommend?: GateRecommend;
	fillBrief?: boolean;
}

export const personTierSchema: z.ZodType<PersonTier> = z.object({
	person: z.literal(true),
	label: tierBase.label,
	deadline: gateDeadlineSchema.optional(),
	...gateBriefFields,
	...gateRecommendField,
});

export const personTierTexts: readonly NodeText[] = [
	{ at: "deadline.at" },
	...gateBriefTexts,
	...gateRecommendTexts,
].map((text) => ({ ...text, at: `cascade[].${text.at}` }));

export const RETRY_CHOICES = ["try-again", "stop"] as const;

export const ASK_TIER_CHOICES = ["accept", "fail"] as const;

export function isPersonTier<T extends object>(
	tier: T | PersonTier,
): tier is PersonTier {
	return "person" in tier && tier.person === true;
}

export function tierLabel(
	tier: { label?: string; person?: true },
	index: number,
): string {
	return tier.label ?? (tier.person === true ? "person" : String(index + 1));
}

export const CASCADE_TEMPLATE_FIELDS = ["tier", "try", "previous"] as const;

export const cascadeOutputFields = ["tier", "tries"] as const;

export type CascadeWords = {
	title: string;
	personChoices: readonly string[];
	recommendOptions?: readonly string[];
};

export function checkCascade(
	node: { id: string; cascade?: readonly ({ label?: string } | PersonTier)[] },
	words: CascadeWords,
	check: NodeCheck,
): void {
	const tiers = node.cascade;
	if (tiers === undefined) return;
	const { title } = words;
	const labels = new Set<string>();
	tiers.forEach((tier, index) => {
		const label = tierLabel(tier, index);
		if (labels.has(label)) {
			check.error(
				`${title} node "${node.id}" has the tier "${label}" more than once. Give each tier its own name.`,
			);
		}
		labels.add(label);
		if (!isPersonTier(tier)) return;
		if (index !== tiers.length - 1) {
			check.error(
				`${title} node "${node.id}" has a person tier before other tiers. Only the last tier can be a person.`,
			);
		}
		checkTierDeadline(node.id, tier, words.personChoices, check);
		checkGateBrief(
			tier,
			{
				subject: `The person tier of "${node.id}"`,
				asks: true,
				options: words.recommendOptions ?? null,
				fix: "",
			},
			check,
		);
	});
}

function checkTierDeadline(
	nodeId: string,
	tier: PersonTier,
	choices: readonly string[],
	check: NodeCheck,
): void {
	const deadline = tier.deadline;
	if (deadline === undefined) return;
	const at = deadline.at?.trim() ?? "";
	if ((at === "") === (deadline.minutes === undefined)) {
		check.error(
			`The deadline of the person tier of "${nodeId}" needs a time or a number of minutes. Give it one of the two.`,
		);
	}
	if (at !== "") check.template(at, "deadline of the person tier");
	if (!choices.includes(deadline.choose)) {
		check.error(
			`The deadline of the person tier of "${nodeId}" chooses "${deadline.choose}", which the person cannot choose. Choose one of: ${choices.join(", ")}.`,
		);
	}
}

export type ModelTierFields = {
	label?: string;
	profile?: ProfileRef;
	decider?: DeciderName;
	model?: string;
	address?: ModelAddress;
};

export function checkModelTier(
	nodeId: string,
	tier: ModelTierFields,
	label: string,
	title: "Decision" | "Value",
	check: NodeCheck,
): void {
	if (tier.address !== undefined) {
		check.error(
			`The tier "${label}" of ${title} node "${nodeId}" sets an address. Put the address on a Model Profile, and pick that profile.`,
		);
	}
	if (
		tier.profile === undefined &&
		tier.decider !== undefined &&
		deciderAddress(tier.decider) === "required"
	) {
		check.error(
			`The tier "${label}" of ${title} node "${nodeId}" uses the decider "${tier.decider}", which needs an address. Pick a Model Profile on ${tier.decider} that has one.`,
		);
	}
}

export function probabilityProblem(input: {
	nodeId: string;
	label: string;
	decider: DeciderName | undefined;
	minConfidence: number | undefined;
	lastModelTier: boolean;
}): string | null {
	const { decider } = input;
	if (decider === undefined || deciderMeasuresProbability(decider)) return null;
	if (!input.lastModelTier) {
		return `The tier "${input.label}" of Decision node "${input.nodeId}" uses ${decider}, which gives no probability. Only the last model tier can use it. Move the tier to the end, or choose another decider.`;
	}
	if (input.minConfidence !== undefined) {
		return `The tier "${input.label}" of Decision node "${input.nodeId}" uses ${decider}, which gives no probability, so it cannot test a minimum confidence. Remove the minimum confidence.`;
	}
	return null;
}

export function checkGateTitle(
	node: { id: string; by: string; title?: string | undefined },
	kind: "Decision" | "Value",
	check: NodeCheck,
): void {
	if (node.title === undefined) return;
	if (node.by !== "person") {
		check.error(
			`${kind} node "${node.id}" has a title, but a person does not answer it. Only a person sees the title. Remove the title, or let a person decide.`,
		);
	}
	check.template(node.title, "title");
}
