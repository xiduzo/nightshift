import { z } from "zod";
import type { NodeCheck } from "../base";
import { labelSchema, reservedOutcomes } from "../names";

export const outcomeColors = [
	"red",
	"orange",
	"amber",
	"yellow",
	"lime",
	"green",
	"teal",
	"cyan",
	"sky",
	"blue",
	"indigo",
	"violet",
	"pink",
	"gray",
] as const;
export const outcomeColorSchema = z.enum(outcomeColors);
export type OutcomeColor = z.infer<typeof outcomeColorSchema>;

export const option = z.object({
	name: labelSchema,
	description: z.string().optional(),
	color: outcomeColorSchema.optional(),
	when: z.string().optional(),
});
export type Option = z.infer<typeof option>;

export const decisionOption = option.extend({
	impact: z.string().optional(),
});

export function optionProblem(
	options: readonly Pick<Option, "name">[],
	name: string,
): string | null {
	const names = options.map((option) => option.name);
	if (names.includes(name)) return null;
	return `"${name}" is not an option of this node. Choose one of: ${names.join(", ")}.`;
}

export type OptionWords = {
	title: string;
	kind: string;
	picker: string;
};

export function checkOptions(
	nodeId: string,
	outcomes: readonly string[],
	words: OptionWords,
	failing: (name: string) => boolean,
	check: NodeCheck,
): void {
	const { title, kind, picker } = words;
	const reserved: readonly string[] = reservedOutcomes;
	const seen = new Set<string>();
	for (const name of outcomes) {
		if (seen.has(name)) {
			check.error(
				`${title} node "${nodeId}" has the ${kind} "${name}" more than once.`,
			);
			continue;
		}
		seen.add(name);
		const valid = labelSchema.safeParse(name);
		if (!valid.success) {
			check.error(
				`${title} node "${nodeId}" has the ${kind} "${name}", which is not a valid label: ${valid.error.issues[0]?.message ?? "not allowed"}`,
			);
			continue;
		}
		if (reserved.includes(name)) {
			check.error(
				`${title} node "${nodeId}" uses the ${kind} "${name}", which is reserved. Do not use: ${reserved.join(", ")}.`,
			);
			continue;
		}
		if (!check.routed(name) && !failing(name)) {
			check.warning(
				`${title} node "${nodeId}" has no edge for "${name}": the run ends there when ${picker} "${name}".`,
			);
		}
	}
}
