import type { DeciderName } from "@nightshift/flows";
import { valueDeciderNameSchema } from "@nightshift/flows";

export const TYPESAFE_API_KEY = "TYPESAFE_API_KEY";

export const LOCAL_DECIDER_MODEL = {
	name: "llama3.2:latest",
	bytes: 2_000_000_000,
} as const;

export const DECIDER_SETUP = {
	typesafeKey: TYPESAFE_API_KEY,
	localModel: LOCAL_DECIDER_MODEL,
} as const;

export const DECIDER_LABELS: Record<DeciderName, string> = {
	typesafe: "TypeSafe Jev",
	openrouter: "Jev on OpenRouter",
	openai: "OpenAI Decisions",
	ollaya: "Ollaya on this computer",
	ollama: "Ollama on this computer",
	openjev: "OpenJev",
	compatible: "OpenAI-compatible server",
};

export const DECIDER_DEFAULTS: Record<
	DeciderName,
	{ decision: string; value: string | null }
> = {
	typesafe: { decision: "jev-latest", value: null },
	openrouter: {
		decision: "~typesafe/jev-latest",
		value: "~openai/gpt-mini-latest",
	},
	openai: { decision: "gpt-6-luna", value: "gpt-5-mini" },
	ollaya: { decision: "laya:latest", value: null },
	ollama: {
		decision: LOCAL_DECIDER_MODEL.name,
		value: LOCAL_DECIDER_MODEL.name,
	},
	openjev: { decision: "openjev-latest", value: null },
	compatible: { decision: "default", value: "default" },
};

export function cannotMakeValueMessage(name: DeciderName): string {
	const labels = valueDeciderNameSchema.options.map(
		(other) => DECIDER_LABELS[other],
	);
	const able =
		labels.length > 1
			? `${labels.slice(0, -1).join(", ")} or ${labels.at(-1)}`
			: (labels[0] ?? "");
	return `${DECIDER_LABELS[name]} cannot make a value. Choose ${able}.`;
}

export function defaultDeciderModel(
	name: DeciderName,
	makes: "decision" | "value",
): string {
	const entry = DECIDER_DEFAULTS[name];
	return makes === "value" ? (entry.value ?? entry.decision) : entry.decision;
}
