import type { AgentHarness, installedSkills } from "@nightshift/agents";
import type {
	DecisionInput,
	DecisionResult,
	ValueInput,
	ValueResult,
} from "@nightshift/agents/types";
import type {
	CliToolStore,
	ConnectionStore,
	ProfileStore,
	SettingsStore,
} from "@nightshift/engine/settings";
import type { AgentHarnessName, AssistantScope } from "@nightshift/flows";
import type { AuthoringSpace } from "./authoring";
import type { ThreadStore } from "./threads";

export type AssistantDeps = {
	profiles: Pick<ProfileStore, "list">;
	settings: Pick<SettingsStore, "current">;
	harnessFor: (name: AgentHarnessName) => AgentHarness | undefined;
	installed: (name: AgentHarnessName) => boolean;
	clonePath: (projectId: string, spaceId?: string) => Promise<string | null>;
	withoutFolder?: (projectId: string) => Promise<boolean>;
	space: (scope: AssistantScope) => AuthoringSpace;
	cliTools: Pick<CliToolStore, "list">;
	connections: Pick<ConnectionStore, "list">;
	skills?: typeof installedSkills;
	threads?: ThreadStore;
	ownFolder?: () => Promise<string>;
	decide?: (input: ValueInput) => Promise<ValueResult>;
	decideOption?: (input: DecisionInput) => Promise<DecisionResult>;
	checkTimeouts?: { agentMs: number; modelMs: number };
};
