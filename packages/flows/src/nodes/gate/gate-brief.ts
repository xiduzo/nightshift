import { z } from "zod";
import type { NodeCheck, NodeText } from "../base";

export const GATE_URGENCIES = ["now", "today", "later"] as const;
export const gateUrgencySchema = z.enum(GATE_URGENCIES);
export type GateUrgency = z.infer<typeof gateUrgencySchema>;

export const DEFAULT_GATE_URGENCY: GateUrgency = "today";

export function isGateUrgency(text: string): text is GateUrgency {
	return (GATE_URGENCIES as readonly string[]).includes(text);
}

export interface GateRecommend {
	option: string;
	reason?: string;
}

export const gateRecommendSchema: z.ZodType<GateRecommend> = z.object({
	option: z.string().trim().min(1),
	reason: z.string().optional(),
});

export interface GateBriefFields {
	urgency?: string;
	situation?: string;
	background?: string;
	recommend?: GateRecommend;
	fillBrief?: boolean;
}

export const gateBriefFields = {
	urgency: z.string().trim().min(1).optional(),
	situation: z.string().optional(),
	background: z.string().optional(),
	fillBrief: z.boolean().optional(),
};

export const gateBriefTexts: readonly NodeText[] = [
	{ at: "urgency" },
	{ at: "situation" },
	{ at: "background" },
];

export const gateRecommendField = {
	recommend: gateRecommendSchema.optional(),
};

export const gateRecommendTexts: readonly NodeText[] = [
	{ at: "recommend.option" },
	{ at: "recommend.reason" },
];

export function briefFieldsSet(fields: GateBriefFields): string[] {
	return (
		["urgency", "situation", "background", "recommend", "fillBrief"] as const
	).filter((name) => fields[name] !== undefined);
}

export type BriefWords = {
	subject: string;
	asks: boolean;
	options: readonly string[] | null;
	fix: string;
};

const hasTemplate = (text: string) => text.includes("{{");

export function checkGateBrief(
	fields: GateBriefFields,
	words: BriefWords,
	check: NodeCheck,
): void {
	const set = briefFieldsSet(fields);
	if (set.length === 0) return;
	if (!words.asks) {
		check.error(
			`${words.subject} sets ${set.join(", ")}, but a person does not answer it. Only a person reads the brief. Remove ${set.length === 1 ? "it" : "them"}, or ${words.fix}.`,
		);
		return;
	}
	const { urgency, situation, background, recommend } = fields;
	if (urgency !== undefined) {
		if (!hasTemplate(urgency) && !isGateUrgency(urgency.trim())) {
			check.error(
				`${words.subject} has the urgency "${urgency}". Use one of: ${GATE_URGENCIES.join(", ")}.`,
			);
		}
		check.template(urgency, "urgency");
	}
	if (situation !== undefined) check.template(situation, "situation");
	if (background !== undefined) check.template(background, "background");
	if (recommend === undefined) return;
	if (words.options === null) {
		check.error(
			`${words.subject} recommends "${recommend.option}", but it has no options to recommend. Remove the recommendation.`,
		);
		return;
	}
	if (
		!hasTemplate(recommend.option) &&
		!words.options.includes(recommend.option.trim())
	) {
		check.error(
			`${words.subject} recommends "${recommend.option}", which is not one of its options. Choose one of: ${words.options.join(", ")}.`,
		);
	}
	check.template(recommend.option, "recommendation");
	if (recommend.reason !== undefined) {
		check.template(recommend.reason, "recommendation reason");
	}
}
