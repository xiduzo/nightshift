import { DECIDER_SETUP } from "@nightshift/agents";
import type { Context } from "@nightshift/api/context";
import { inContainer } from "@nightshift/devices";
import {
	createConfigUse,
	createToolLaunchers,
	openDeviceDocument,
	secretStore,
} from "@nightshift/engine";
import { type DeciderSetupDeps, wireAgents } from "@nightshift/engine/agents";
import { type DeviceConfig, wireSettings } from "@nightshift/engine/settings";
import type { Telemetry } from "@nightshift/telemetry";
import { programChecks } from "./agents";
import {
	type DaemonEnv,
	type HotRegistry,
	type HotSlots,
	secretFiles,
	secretsDir,
} from "./runtime";

type ConfigOptions = Parameters<typeof wireSettings>[0];
type ConfigUseDeps = Parameters<typeof createConfigUse>[0];

export function openDeviceConfig(
	options: Parameters<typeof openDeviceDocument>[0],
) {
	return openDeviceDocument(options);
}

type OfThisComputer = Pick<ConfigOptions, "computerAccess">;

export async function wireDaemonConfig(
	deps: OfThisComputer & {
		access: ConfigOptions["access"];
		env: DaemonEnv;
		dataDir: string;
		document: ConfigOptions["document"];
		personal: ConfigOptions["personal"];
		projects: ConfigOptions["projects"];
	},
) {
	const { env, dataDir } = deps;
	const fallbacks: Record<string, string | undefined> = {
		...secretFiles(secretsDir()),
		...process.env,
		...env,
	};
	const keyStore =
		env.NIGHTSHIFT_KEY_STORE === "file" ? { prefer: "file" as const } : {};

	const config = wireSettings({
		computerAccess: deps.computerAccess,
		access: deps.access,
		document: deps.document,
		env: fallbacks,
		secrets: await secretStore({ dataDir, ...keyStore }),
		personal: deps.personal,
		projects: deps.projects,
	});
	const { settings, connections, cliTools, profiles } = config;
	await Promise.all(
		[settings, connections, cliTools, profiles].map((store) => store.load()),
	);
	const toolLaunchers = createToolLaunchers({
		tools: cliTools,
		secretEnv: (names, use) => connections.secretEnv(names, use),
		dataDir,
		env: { ...process.env, ...env },
	});
	return { config, keyStore, toolLaunchers };
}

export async function wireSetups(
	deps: OfThisComputer & {
		slots: Pick<HotSlots<HotRegistry>, "replace">;
		config: DeviceConfig;
		toolLaunchers: ConfigUseDeps["toolLaunchers"];
		deviceId: string;
		space: ConfigUseDeps["space"];
		ollama: DeciderSetupDeps["ollama"];
		usage: Pick<Telemetry, "note">;
	},
) {
	const { slots, config } = deps;
	const checks: Context["checks"] = {
		...programChecks(),
		harness: async (harness, bin) => {
			const check = await programChecks().harness(harness, bin);
			deps.usage.note({
				kind: "agent-checked",
				harness,
				installed: check.path !== null,
				signIn: check.signIn,
			});
			return check;
		},
	};
	const agentSetup = await slots.replace(
		"nightshiftAgentSetup",
		() =>
			wireAgents({
				computerAccess: deps.computerAccess,
				stores: config,
				check: (harness, bin) => checks.harness(harness, bin),
				container: inContainer(),
			}).agent,
		(before) => before.stop(),
	);
	const deciderSetup = await slots.replace(
		"nightshiftDeciderSetup",
		() =>
			wireAgents({
				computerAccess: deps.computerAccess,
				stores: config,
				check: async () => ({ signIn: "unknown", account: null }),
				ollama: deps.ollama,
				localModel: DECIDER_SETUP.localModel,
				typesafeKey: DECIDER_SETUP.typesafeKey,
				container: inContainer(),
			}).decider,
		(before) => before.stop(),
	);
	const { connections, cliTools, profiles } = config;
	const configUse = createConfigUse({
		deviceId: deps.deviceId,
		space: deps.space,
		connections,
		cliTools,
		profiles,
		toolLaunchers: deps.toolLaunchers,
	});
	return { checks, agentSetup, deciderSetup, configUse };
}
