import type {
	AssistantAgent,
	BuiltinAnswer,
	BuiltinModelAnswer,
	BuiltinStatus,
} from "@nightshift/flows";
import { type AgentChoice, requestAgent } from "./agent-choice";

export type AnswerPick =
	| { agent: AgentChoice }
	| { model: BuiltinAnswer | null };

export type PickedAnswer = AssistantAgent & {
	modelAnswer?: BuiltinModelAnswer;
};

export function defaultRequest(
	saved: BuiltinAnswer | undefined,
	status: BuiltinStatus | undefined,
): PickedAnswer {
	if (saved) {
		const { kind: _, ...rest } = saved;
		return saved.kind === "model" ? { modelAnswer: saved } : rest;
	}
	const now = status?.answers;
	if (!now) return {};
	if (now.kind === "model") {
		return {
			modelAnswer: {
				kind: "model",
				...(now.profile !== undefined
					? { profile: now.profile }
					: {
							decider: now.decider,
							...(now.model !== undefined ? { model: now.model } : {}),
						}),
			},
		};
	}
	if (now.profile !== null) return { profile: now.profile };
	return {
		harness: now.harness,
		model: now.model,
		...(now.effort
			? { effort: now.effort as NonNullable<AssistantAgent["effort"]> }
			: {}),
	};
}

export function overrideRequest(
	pick: AnswerPick,
	defaultModel: (harness: NonNullable<AgentChoice["harness"]>) => string,
): PickedAnswer {
	if ("agent" in pick) return requestAgent(pick.agent, defaultModel);
	return pick.model?.kind === "model" ? { modelAnswer: pick.model } : {};
}
