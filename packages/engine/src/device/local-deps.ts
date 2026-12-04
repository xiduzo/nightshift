import type { Decider } from "@nightshift/agents/types";
import type { AgentHarnessName } from "@nightshift/flows";
import type { ArtifactStore } from "../artifacts";
import type { SecretUse } from "../contract";
import type { Git } from "../git";
import type { RunFolders } from "../run-folders";
import type {
	DeviceCliToolsPort,
	DeviceConnectionsPort,
	DeviceProfilesPort,
	DeviceProjectPort,
	Harnesses,
} from "./ports";
import type { StepMarks } from "./step-mark";
import type { ToolLaunchers } from "./tool-launchers";
import type { DeciderFacts, StepKnowledge } from "./types";

export type DeviceConnections = DeviceConnectionsPort;

export type DeviceCliTools = DeviceCliToolsPort;

export type LocalDeviceDeps = {
	id: string;
	name: string;
	harnesses: Harnesses;
	stepMarks: Pick<StepMarks, "mark">;
	decider?: Decider;
	builtinModels?: () => NonNullable<DeciderFacts["builtin"]>;
	connections?: DeviceConnections;
	cliTools?: DeviceCliTools;
	profiles?: DeviceProfilesPort;
	checkProject?: DeviceProjectPort;
	which?: (program: string) => string | null;
	toolLaunchers?: Pick<ToolLaunchers, "prepare" | "forCommand" | "guarded">;
	clonePath?: (projectId: string) => Promise<string | null>;
	keptWorkGone?: (run: {
		id: string;
		projectId: string;
	}) => Promise<string | null>;
	runFolders?: Pick<RunFolders, "make">;
	git?: Git;
	snapshots?: boolean;
	artifacts?: Pick<ArtifactStore, "save" | "answerFolder">;
	knowledge?: StepKnowledge;
	sessionEnv?: (session: {
		harness: AgentHarnessName;
		runId: string;
		stepId: string;
	}) => {
		env: Record<string, string>;
		values: readonly string[];
		config?: Record<string, string>;
	};
	secretValues?: (use?: SecretUse) => Promise<readonly string[]>;
	privateNetwork?: () => boolean;
	resolve?: (hostname: string) => Promise<string[]>;
};

export const NO_CONNECTIONS: DeviceConnections = {
	names: () => new Set(),
	async mcpServersFor(node, _use) {
		return (node.connections ?? []).length > 0
			? {
					ok: false,
					message: `The node uses connections (${node.connections?.join(", ")}), but there are none. Add them under Agents → Tools.`,
				}
			: { ok: true, servers: {} };
	},
	async secretEnv(names, _use) {
		const missing = names.filter((name) => process.env[name] === undefined);
		if (missing.length > 0) return { ok: false, missing };
		return {
			ok: true,
			env: Object.fromEntries(
				names.map((name) => [name, process.env[name] ?? ""]),
			),
		};
	},
};
