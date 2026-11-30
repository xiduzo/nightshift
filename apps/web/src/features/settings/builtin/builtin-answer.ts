import {
	type AssistantAgent,
	type BuiltinAgent,
	type BuiltinAnswer,
	type BuiltinStatus,
	type BuiltinTakes,
	deciderNameSchema,
} from "@nightshift/flows";

export const TAKES_LABEL: Record<BuiltinTakes, string> = {
	"agent-with-tools": "An agent",
	either: "An agent or a model",
	model: "A model",
};

const PROFILE = "profile:";
const DECIDER = "decider:";

export const profileValue = (name: string) => `${PROFILE}${name}`;
export const deciderValue = (name: string) => `${DECIDER}${name}`;

export function deciderOfValue(value: string) {
	if (!value.startsWith(DECIDER)) return undefined;
	const decider = deciderNameSchema.safeParse(value.slice(DECIDER.length));
	return decider.success ? decider.data : undefined;
}

export function answerOfModel(value: string): BuiltinAnswer | null {
	if (value.startsWith(PROFILE)) {
		const profile = value.slice(PROFILE.length);
		return profile ? { kind: "model", profile } : null;
	}
	const decider = deciderOfValue(value);
	return decider ? { kind: "model", decider } : null;
}

export function answerOfAgent(agent: AssistantAgent): BuiltinAnswer | null {
	if (agent.profile !== undefined) {
		return {
			kind: "agent",
			profile: agent.profile,
			...(agent.harness ? { harness: agent.harness } : {}),
			...(agent.model ? { model: agent.model } : {}),
			...(agent.effort ? { effort: agent.effort } : {}),
		};
	}
	if (agent.harness === undefined || !agent.model) return null;
	return {
		kind: "agent",
		harness: agent.harness,
		model: agent.model,
		...(agent.effort ? { effort: agent.effort } : {}),
	};
}

export type ShownAnswer = {
	agent: AssistantAgent;
	model: string | undefined;
};

const NOTHING: ShownAnswer = { agent: {}, model: undefined };

export function shownAnswer(
	saved: BuiltinAnswer | undefined,
	status: BuiltinStatus | undefined,
): ShownAnswer {
	if (saved) {
		if (saved.kind === "model") {
			if (saved.profile !== undefined)
				return { agent: {}, model: profileValue(saved.profile) };
			return saved.decider !== undefined
				? { agent: {}, model: deciderValue(saved.decider) }
				: NOTHING;
		}
		const { kind: _, ...agent } = saved;
		return { agent, model: undefined };
	}
	const now = status?.answers;
	if (!now) return NOTHING;
	if (now.kind === "model") {
		return {
			agent: {},
			model:
				now.profile !== undefined
					? profileValue(now.profile)
					: deciderValue(now.decider),
		};
	}
	if (now.profile !== null)
		return { agent: { profile: now.profile }, model: undefined };
	return {
		agent: {
			harness: now.harness,
			model: now.model,
			...(now.effort ? { effort: now.effort as AssistantAgent["effort"] } : {}),
		},
		model: undefined,
	};
}

export function limitText(limits: BuiltinAgent["limits"]): string {
	const parts = [
		limits.usd !== undefined ? `$${limits.usd.toFixed(2)}` : null,
		limits.turns !== undefined
			? `${limits.turns} ${limits.turns === 1 ? "turn" : "turns"}`
			: null,
	].filter(Boolean);
	return parts.length > 0 ? parts.join(" · ") : "One call";
}
