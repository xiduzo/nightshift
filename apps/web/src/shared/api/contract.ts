import type { ApiInputs, ApiOutputs } from "@nightshift/client";
import type { AgentNode, Outcome } from "@nightshift/flows";

export type PermissionMode = NonNullable<AgentNode["permissionMode"]>;
export type Effort = NonNullable<AgentNode["effort"]>;
export type { Outcome };

export type ProfileRow = ApiOutputs["profiles"]["list"][number];
export type AgentProfileRow = Extract<ProfileRow, { harness: unknown }>;
export type ModelProfileRow = Extract<ProfileRow, { decider: unknown }>;
export type ProfileInput = ApiInputs["profiles"]["save"];
export type AgentProfileInput = Extract<ProfileInput, { harness: unknown }>;

export type HarnessRow = ApiOutputs["harnesses"]["list"][number];
export type HarnessRowName = HarnessRow["name"];

export type ConnectionList = ApiOutputs["connections"]["list"];
export type Connection = ConnectionList["connections"][number];
export type SecretView = ConnectionList["secrets"][number];
export type SecretSource = Connection["variables"][number]["source"];
export type McpServer = Connection["server"];
export type CliCheck = ApiOutputs["connections"]["check"];
export type CliTool = ApiOutputs["cliTools"]["list"][number];
export type CheckTarget = ApiInputs["connections"]["check"]["target"];
export type McpTestResult = ApiOutputs["connections"]["test"];
export type ProjectSecretRow =
	ApiOutputs["projects"]["secrets"]["secrets"][number];

export type FoundProgram = ApiOutputs["programs"]["found"][number];

export type AgentSetupStatus = ApiOutputs["agentSetup"]["status"];
export type AgentSetupView = AgentSetupStatus["agents"][number];
export type AgentSetupJob = AgentSetupView["job"];

export type DeciderSetupStatus = ApiOutputs["deciderSetup"]["status"];
export type DeciderSetupJob = DeciderSetupStatus["job"];

export type OtherDevice = ApiOutputs["devices"]["others"][number];
export type MergePreview = ApiOutputs["devices"]["merge"]["preview"];
export type MergeResult = ApiOutputs["devices"]["merge"]["run"];

export type SettingsView = ApiOutputs["settings"]["get"];

export type Knowledge = ApiOutputs["knowledge"]["get"];
export type KnowledgeFile = Knowledge["files"][number];
export type KnowledgeHit = ApiOutputs["knowledge"]["search"][number];
export type KnowledgeEvaluation = ApiOutputs["knowledge"]["evaluate"];
export type KnowledgeMap = ApiOutputs["knowledge"]["graph"];
export type KnowledgeUse = ApiOutputs["knowledge"]["use"];
