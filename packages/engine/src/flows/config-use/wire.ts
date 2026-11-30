import { loginReferences } from "../../device";
import type { SecretList } from "../../secrets";
import type {
	CliToolStore,
	ConnectionStore,
	ProfileStore,
} from "../../settings";
import {
	type CliToolInUse,
	listCliToolUse,
} from "./application/list-cli-tool-use";
import {
	type ConnectionInUse,
	listConnectionUse,
	type SecretInUse,
} from "./application/list-connection-use";
import {
	listProfileUse,
	type ProfileInUse,
} from "./application/list-profile-use";
import {
	listSharedSecretUse,
	type SharedSecretInUse,
} from "./application/list-shared-secret-use";
import type { ToolSignIns } from "./application/ports";
import type { SpaceFlowReader } from "./domain/flow-use";
import type { Asker, SecretOwner } from "./domain/secret-users";

export type { Asker } from "./domain/secret-users";

export type ConfigUseDeps = {
	deviceId: string;
	space(at: Asker): SpaceFlowReader;
	connections: Pick<
		ConnectionStore,
		"list" | "secrets" | "projectSecrets" | "spaceSecrets"
	>;
	cliTools: Pick<CliToolStore, "list">;
	profiles: Pick<ProfileStore, "list">;
	toolLaunchers: ToolSignIns;
};

export type ConfigUse = {
	connections(at: Asker): Promise<{
		connections: ConnectionInUse[];
		secrets: SecretInUse[];
		personal: SecretList["personal"];
	}>;
	cliTools(at: Asker): Promise<CliToolInUse[]>;
	profiles(at: Asker): Promise<ProfileInUse[]>;
	sharedSecrets(
		at: Asker,
		owner: SecretOwner,
	): Promise<SharedSecretInUse[] | null>;
};

export function wireConfigUse(deps: ConfigUseDeps): ConfigUse {
	const ports = {
		device: { id: deps.deviceId },
		spaces: { open: (at: Asker) => deps.space(at) },
		connections: deps.connections,
		cliTools: deps.cliTools,
		profiles: deps.profiles,
		toolLaunchers: deps.toolLaunchers,
		logins: { references: loginReferences },
	};
	const connections = listConnectionUse(ports);
	const cliTools = listCliToolUse(ports);
	const profiles = listProfileUse(ports);
	const sharedSecrets = listSharedSecretUse(ports);
	return {
		connections: (at) => connections({ at }),
		cliTools: (at) => cliTools({ at }),
		profiles: (at) => profiles({ at }),
		sharedSecrets: (at, owner) => sharedSecrets({ at, owner }),
	};
}
