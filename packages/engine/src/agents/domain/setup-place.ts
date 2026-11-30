import { Refusal } from "@nightshift/refusal";

export type SetupPlace = { container: boolean; platform: string };

export type AgentSetupBlock = "elsewhere" | "container" | "platform";

const PLATFORMS: readonly string[] = ["darwin", "linux"];

export const AGENT_BLOCKED: Record<AgentSetupBlock, string> = {
	elsewhere: "Open Night Shift on that computer to set up an agent there.",
	container:
		"Night Shift runs in a container here, so an install would not last. Add the agent to its image.",
	platform: "Night Shift can set up an agent on macOS and Linux only.",
};

export const DECIDER_BLOCKED: Record<AgentSetupBlock, string> = {
	elsewhere: "Open Night Shift on that computer to set up a decider there.",
	container:
		"Night Shift runs in a container here. Its image has Ollama already. Choose the decider in Settings.",
	platform: "Night Shift can set up a decider on macOS and Linux only.",
};

export function setupBlock(
	here: boolean,
	place: SetupPlace,
): AgentSetupBlock | null {
	if (!here) return "elsewhere";
	if (place.container) return "container";
	if (!PLATFORMS.includes(place.platform)) return "platform";
	return null;
}

export function refuseBlocked(
	here: boolean,
	place: SetupPlace,
	blocked: Record<AgentSetupBlock, string>,
): void {
	const block = setupBlock(here, place);
	if (block) throw new Refusal("forbidden", blocked[block]);
}
