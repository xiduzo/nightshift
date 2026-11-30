import { z } from "zod";
import type { Flow } from "../flow";
import { nameSchema } from "../nodes";
import { kitFlow } from "./kits";
import {
	KNOWLEDGE_FOLDER_INPUT,
	type KnowledgeSourceKit,
	knowledgeSourceKitSchema,
} from "./knowledge";

export const knowledgeSourceSchema = z.object({
	kit: knowledgeSourceKitSchema,
	inputs: z.record(nameSchema, z.string().max(20_000)),
});
export type KnowledgeSource = z.infer<typeof knowledgeSourceSchema>;

export function knowledgeKitInputs(kit: string): NonNullable<Flow["inputs"]> {
	return kitFlow(kit)?.inputs ?? [];
}

export function knowledgeSourceFields(
	kit: KnowledgeSourceKit,
): NonNullable<Flow["inputs"]> {
	return knowledgeKitInputs(kit).filter(
		(input) => input.name !== KNOWLEDGE_FOLDER_INPUT,
	);
}

export function knowledgeSourceBracesProblem(
	source: KnowledgeSource,
): string | null {
	const labels = knowledgeKitInputs(source.kit)
		.filter((input) => source.inputs[input.name]?.includes("{{"))
		.map((input) => input.label ?? input.name);
	if (labels.length === 0) return null;
	return `${labels.join(", ")} cannot contain {{. Remove it.`;
}
