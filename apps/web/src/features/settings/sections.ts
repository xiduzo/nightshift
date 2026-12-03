import {
	BotIcon,
	CpuIcon,
	LeafIcon,
	MonitorIcon,
	PlayIcon,
	SparklesIcon,
	TerminalIcon,
	UserIcon,
	WrenchIcon,
} from "lucide-react";
import { type AgentsPart, agentsPartOfItem } from "@/features/agents";

export type SettingsSearch = {
	section?: string;
	agent?: string;
	item?: string;
};

export const SECTIONS = [
	{
		key: "builtin",
		label: "Night Shift's agents",
		icon: SparklesIcon,
		line: "Seven agents help you build, explain, learn and decide. Choose who answers for each.",
	},
	{
		key: "agents",
		label: "Your agents",
		icon: BotIcon,
		line: "Profiles do the work of a step. A flow picks one by its name.",
	},
	{
		key: "harnesses",
		label: "Your harnesses",
		icon: TerminalIcon,
		line: "The programs an agent runs on, such as Claude Code or Codex.",
	},
	{
		key: "models",
		label: "Models",
		icon: CpuIcon,
		line: "Models that give one answer: to decide in a run and for short answers.",
	},
	{
		key: "tools",
		label: "Tools",
		icon: WrenchIcon,
		line: "The programs and connections a profile gives its agent.",
	},
	{
		key: "runs",
		label: "Runs",
		icon: PlayIcon,
		line: "Schedules, how many runs at once, limits, cleanup.",
	},
	{
		key: "energy",
		label: "Cleaner hours",
		icon: LeafIcon,
		line: "Hours with more sun and wind in the grid. Night Shift needs to know where this computer is.",
	},
	{
		key: "computer",
		label: "This computer",
		icon: MonitorIcon,
		line: "Data folder, Host, network, phone, monitoring.",
	},
	{
		key: "you",
		label: "You",
		icon: UserIcon,
		line: "Notifications and appearance.",
	},
] as const;

export type Section = (typeof SECTIONS)[number];
export type SectionKey = Section["key"];

export const AGENTS_PARTS: Partial<Record<SectionKey, AgentsPart["only"]>> = {
	agents: "profiles",
	harnesses: "harnesses",
	models: "models",
	tools: "tools",
};

export function settingsSearchOfAgents(item?: string): SettingsSearch {
	const part = agentsPartOfItem(item);
	const section = SECTIONS.find((one) => AGENTS_PARTS[one.key] === part);
	return {
		...(section ? { section: section.key } : {}),
		...(item ? { item } : {}),
	};
}
