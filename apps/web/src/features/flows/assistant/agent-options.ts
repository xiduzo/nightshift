import { type BuiltinAgentId, harnessTakesTools } from "@nightshift/flows";
import { useQuery } from "@tanstack/react-query";
import {
	type HarnessName,
	harnessInfo,
	harnessQueries,
	profileQueries,
	useCustomAgents,
} from "@/features/agents";
import { settingsQueries } from "@/features/settings";
import type { AgentProfileRow } from "@/shared/api";
import type { AgentChoice } from "./agent-choice";

export type AgentPurpose = "suggest" | "chat" | "run";

export type DefaultAnswer = {
	agent: BuiltinAgentId;
	label: string;
	active: boolean;
	onPick: () => void;
};

const quiet = { staleTime: 30_000, meta: { quietErrors: true } } as const;

export function useAgentOptions(purpose: AgentPurpose) {
	const profiles = useQuery({ ...profileQueries.agents(), ...quiet });
	const harnesses = useQuery({ ...harnessQueries.list(), ...quiet });
	const settings = useQuery({ ...settingsQueries.get(), ...quiet });
	const customAgents = useCustomAgents();
	const added = (harnesses.data ?? []).filter((h) => h.added);
	const fits = (harness: HarnessName) =>
		purpose !== "chat" || harnessTakesTools(harness);
	const list = profiles.data ?? [];
	const setting = settings.data?.values.assistantProfile?.trim() ?? "";
	const fromSetting = list.find((p) => p.name === setting);
	const forHelp =
		fromSetting && fits(fromSetting.harness)
			? fromSetting
			: list.find(
					(p) => added.some((h) => h.name === p.harness) && fits(p.harness),
				);
	return {
		profiles: list,
		harnesses: added,
		forHelp,
		fits,
		info: (name: HarnessName) => harnessInfo(name, customAgents),
	};
}

export type Options = ReturnType<typeof useAgentOptions>;

export function resolve(choice: AgentChoice, options: Options) {
	const none = choice.profile === undefined && choice.harness !== undefined;
	const usesHelp = choice.profile === undefined && !none;
	const profile: AgentProfileRow | undefined = usesHelp
		? options.forHelp
		: options.profiles.find((p) => p.name === choice.profile);
	const harness: HarnessName =
		choice.harness ??
		profile?.harness ??
		options.harnesses[0]?.name ??
		"claude-code";
	const model =
		choice.model ??
		(none ? options.info(harness).defaultModel : (profile?.model ?? ""));
	const effort = choice.effort ?? (none ? undefined : profile?.effort);
	return {
		none,
		usesHelp,
		profile,
		harness,
		model,
		effort,
		locked: usesHelp && !options.forHelp,
	};
}

export function choiceLabel(
	choice: AgentChoice,
	info: (name: HarnessName) => { label: string },
): string {
	const parts =
		choice.profile !== undefined
			? [
					choice.profile,
					choice.harness ? info(choice.harness).label : null,
					choice.model,
				]
			: choice.harness !== undefined
				? [info(choice.harness).label, choice.model]
				: ["Profile for help"];
	return parts.filter(Boolean).join(" · ");
}

export function chatRefusal(
	choice: AgentChoice,
	purpose: AgentPurpose,
	options: Options,
): string | null {
	if (purpose !== "chat") return null;
	const profile =
		choice.profile !== undefined
			? options.profiles.find((p) => p.name === choice.profile)
			: choice.harness === undefined
				? options.forHelp
				: undefined;
	const harness = choice.harness ?? profile?.harness;
	if (harness === undefined || options.fits(harness)) return null;
	return `${options.info(harness).label} cannot read your flow or propose changes. Choose Claude Code, Codex or OpenCode.`;
}

export function harnessList(choice: AgentChoice, options: Options) {
	const list = options.harnesses.map((h) => ({ name: h.name, added: true }));
	if (choice.harness && !list.some((h) => h.name === choice.harness))
		list.push({ name: choice.harness, added: false });
	return list;
}
