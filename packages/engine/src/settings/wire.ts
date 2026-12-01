import { HARNESS_LABELS } from "@nightshift/agents/harness-facts";
import { findProgram } from "@nightshift/agents/types";
import type { Access, ComputerAccess } from "../access";
import type { DeviceDocument } from "../documents";
import type {
	ComputerSecrets,
	PersonalSecrets,
	ProjectSecrets,
} from "../secrets";
import { type CliToolStore, wireCliTools } from "./cli-tools";
import {
	type ConnectionStore,
	type SecretEdits,
	wireConnections,
} from "./connections";
import { type Edits, wireEdits } from "./edits";
import { type ProfileStore, wireProfiles } from "./profiles";
import {
	type SettingsStore,
	type WiredSettings,
	wireSettings as wireSettingsStore,
} from "./settings";

export type ConfigStores = {
	settings: SettingsStore;
	connections: ConnectionStore;
	cliTools: CliToolStore;
	profiles: ProfileStore;
};

export type DeviceConfigUseCases = Edits &
	SecretEdits &
	Pick<WiredSettings, "viewSettings" | "saveSettings"> & {
		saveCliTool: ReturnType<typeof wireCliTools>["saveCliTool"];
		removeProfile: ReturnType<typeof wireProfiles>["removeProfile"];
		expandConnectionForTest: ReturnType<
			typeof wireConnections
		>["expandConnectionForTest"];
	};

export type DeviceConfig = ConfigStores & {
	deviceConfig: DeviceConfigUseCases;
};

export function wireSettings(deps: {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	document: DeviceDocument;
	access: Pick<Access, "openSpace">;
	env: Readonly<Record<string, string | undefined>>;
	secrets: ComputerSecrets;
	personal?: () => PersonalSecrets | null;
	projects?: () => ProjectSecrets | null;
	programs?: (program: string) => string | null;
}): DeviceConfig {
	const { document, env, secrets, personal, projects, computerAccess } = deps;
	const where = deps.programs ?? ((program: string) => findProgram(program));
	const { viewSettings, saveSettings, ...settings } = wireSettingsStore({
		computerAccess,
		document,
		env,
	});
	const { expandConnectionForTest, secretEdits, ...connections } =
		wireConnections({
			computerAccess,
			access: deps.access,
			document,
			env,
			secrets,
			host: () => settings.current().host,
			...(personal ? { personal } : {}),
			...(projects ? { projects } : {}),
		});
	const { saveCliTool, ...cliTools } = wireCliTools({
		computerAccess,
		document,
	});
	const { removeProfile, ...profiles } = wireProfiles({
		computerAccess,
		document,
	});
	const edits = wireEdits({
		computerAccess,
		settings,
		profiles,
		connections,
		cliTools,
		programs: { where },
		labels: HARNESS_LABELS,
	});
	return {
		settings,
		connections,
		cliTools,
		profiles,
		deviceConfig: {
			...edits,
			...secretEdits,
			viewSettings,
			saveSettings,
			saveCliTool,
			removeProfile,
			expandConnectionForTest,
		},
	};
}
