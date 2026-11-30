import type {
	AgentHarness,
	AgentHarnessName,
	McpServerConfig,
} from "@nightshift/agents/types";
import type { ProfileSettings } from "@nightshift/flows";
import type { SecretEnv, SecretUse } from "../contract";
import type { DeviceCliTool, DeviceCliToolGuide } from "./words";

export type Harnesses = {
	get(name: AgentHarnessName, use?: SecretUse): AgentHarness | undefined;
	names(): readonly AgentHarnessName[];
};
export type DeviceMcpExpansion =
	| {
			ok: true;
			servers: Record<string, McpServerConfig>;
			values?: string[];
	  }
	| { ok: false; message: string };

export type DeviceConnectionsPort = {
	names(): ReadonlySet<string>;
	mcpServersFor(
		node: { connections?: string[] },
		use?: SecretUse,
	): Promise<DeviceMcpExpansion>;
	secretEnv(names: readonly string[], use?: SecretUse): Promise<SecretEnv>;
};

export type DeviceCliToolsPort = {
	names(): ReadonlySet<string>;
	program(name: string): string;
	guides(names: readonly string[]): Promise<DeviceCliToolGuide[]>;
};

export type DeviceCliToolLookup = {
	get(name: string): DeviceCliTool | null;
	list(): DeviceCliTool[];
};

export type DeviceProfilesPort = {
	settingsFor(id: string): ProfileSettings | null;
};

export type DeviceProjectReadiness = {
	steps: readonly {
		id: string;
		status: string;
		problem: string | null;
	}[];
};

export type DeviceProjectPort = {
	check(repoPath: string): Promise<DeviceProjectReadiness>;
};
