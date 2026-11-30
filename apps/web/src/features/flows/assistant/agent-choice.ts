import type { AssistantAgent } from "@nightshift/flows";

export type AgentChoice = AssistantAgent;

export function requestAgent(
	choice: AgentChoice,
	defaultModel: (harness: NonNullable<AgentChoice["harness"]>) => string,
): AssistantAgent {
	const model = choice.model?.trim() || undefined;
	if (choice.profile !== undefined) {
		return {
			profile: choice.profile,
			...(choice.harness ? { harness: choice.harness } : {}),
			...(model ? { model } : {}),
			...(choice.effort ? { effort: choice.effort } : {}),
		};
	}
	if (choice.harness === undefined) return {};
	return {
		harness: choice.harness,
		model: model ?? defaultModel(choice.harness),
		...(choice.effort ? { effort: choice.effort } : {}),
	};
}

type Harness = NonNullable<AgentChoice["harness"]>;

export function pickModel(
	choice: AgentChoice,
	pick: { harness: Harness; model: string },
	profile: { name: string; harness?: Harness } | undefined,
): AgentChoice {
	const effort = choice.effort ? { effort: choice.effort } : {};
	const usesProfile =
		choice.profile !== undefined ||
		(choice.harness === undefined && profile !== undefined);
	if (!usesProfile)
		return { harness: pick.harness, model: pick.model, ...effort };
	return {
		profile: choice.profile ?? profile?.name ?? "",
		...(pick.harness !== profile?.harness ? { harness: pick.harness } : {}),
		model: pick.model,
		...effort,
	};
}

export function profileModel({
	harness: _,
	model: __,
	...rest
}: AgentChoice): AgentChoice {
	return rest;
}
