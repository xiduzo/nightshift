import { type BuiltinAgentId, builtinAgent } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { harnessInfo, useCustomAgents } from "@/features/agents";
import {
	answerOfModel,
	settingsQueries,
	shownAnswer,
	useModelOptions,
} from "@/features/settings";
import { answersLabel, useBuiltinAgent } from "@/shared/agent-button";
import type { AgentChoice } from "./agent-choice";
import type { AgentMenusProps } from "./agent-picker";
import {
	defaultRequest,
	overrideRequest,
	type PickedAnswer,
} from "./picked-answer";

type Override = { agent: AgentChoice } | { model: string } | null;

export function useBuiltinPick(id: BuiltinAgentId): {
	menus: AgentMenusProps;
	request: PickedAnswer;
	reset: () => void;
} {
	const { takes } = builtinAgent(id);
	const [picked, setPicked] = useState<{
		id: BuiltinAgentId;
		pick: Override;
	}>({ id, pick: null });
	const override = picked.id === id ? picked.pick : null;
	const setOverride = (pick: Override) => setPicked({ id, pick });
	const status = useBuiltinAgent(id);
	const settings = useQuery({
		...settingsQueries.get(),
		staleTime: 30_000,
		meta: { quietErrors: true },
	});
	const customAgents = useCustomAgents();
	const modelOptions = useModelOptions();
	const saved = settings.data?.values.builtinAgents[id];
	const fallback = shownAnswer(saved, status);
	const shown =
		override === null
			? fallback
			: "agent" in override
				? { agent: override.agent, model: undefined }
				: { agent: {}, model: override.model };
	const label = status?.answers
		? answersLabel(
				status.answers,
				(harness) => harnessInfo(harness, customAgents).label,
			)
		: "Not set";
	const defaultModel = (harness: NonNullable<AgentChoice["harness"]>) =>
		harnessInfo(harness, customAgents).defaultModel;

	return {
		menus: {
			purpose: takes === "agent-with-tools" ? "chat" : "suggest",
			choice: shown.agent,
			onChoiceChange: (agent) => setOverride({ agent }),
			agents: takes !== "model",
			...(takes === "either"
				? {
						models: {
							label: "Models",
							options: modelOptions,
							value: shown.model,
							onPick: (value) => {
								if (value) setOverride({ model: value });
							},
						},
					}
				: {}),
			fallback: {
				agent: id,
				label,
				active: override === null,
				onPick: () => setOverride(null),
			},
		},
		request:
			override === null
				? defaultRequest(saved, status)
				: overrideRequest(
						"agent" in override
							? override
							: { model: answerOfModel(override.model) },
						defaultModel,
					),
		reset: () => setOverride(null),
	};
}
