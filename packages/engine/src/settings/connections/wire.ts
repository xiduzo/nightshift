import type { AgentNode, McpServer } from "@nightshift/flows";
import { now as timeNow } from "@nightshift/time";
import type { Access, ComputerAccess } from "../../access";
import {
	type Actor,
	NIGHT_SHIFT,
	type PersonActor,
	type ProjectRef,
	type SecretEnv,
	type SecretUse,
} from "../../contract";
import type { DeviceDocument } from "../../documents";
import {
	type ComputerSecrets,
	type ExpandedEnv,
	type PersonalSecrets,
	type ProjectSecretName,
	type ProjectSecrets,
	type SecretList,
	type SecretScope,
	type SecretSource,
	wireSecrets,
} from "../../secrets";
import { yjsSavedConnections } from "./adapters/out/yjs-saved-connections";
import { expandConnectionForTest } from "./application/expand-connection-for-test";
import { expandConnections } from "./application/expand-connections";
import {
	type Connection,
	writeConnection,
} from "./application/write-connection";
import type { McpExpansion } from "./domain/mcp-expansion";
import {
	type ConnectionInput,
	referencesByName,
	withVariables,
} from "./domain/saved-connection";

export type SecretBackend = ComputerSecrets;

export type ConnectionStore = {
	load(): Promise<void>;
	names(): ReadonlySet<string>;
	list(): Connection[];
	get(name: string): Connection | null;
	save(input: ConnectionInput): Promise<Connection>;
	remove(name: string): Promise<void>;
	secrets(actor: Actor, named?: Iterable<string>): Promise<SecretList>;
	secret(name: string, use?: SecretUse): Promise<string | undefined>;
	webhookSecret(name: string, project: ProjectRef): Promise<string | undefined>;
	secretSource(name: string): SecretSource;
	setSecret(name: string, value: string, scope?: SecretScope): Promise<void>;
	removeSecret(name: string, scope?: SecretScope): Promise<void>;
	moveSecret(name: string, to: SecretScope): Promise<void>;
	moveToProject(
		name: string,
		from: SecretScope,
		project: ProjectRef,
		personId: string,
	): Promise<void>;
	projectSecrets(
		actor: PersonActor,
		project: ProjectRef,
	): Promise<ProjectSecretName[]>;
	spaceSecrets(
		actor: PersonActor,
		spaceId: string,
	): Promise<ProjectSecretName[]>;
	mcpServersFor(
		node: Pick<AgentNode, "connections">,
		use?: SecretUse,
	): Promise<McpExpansion>;
	expandForTest(
		target: { name: string } | { server: McpServer },
	): Promise<{ expansion: McpExpansion; values: string[] }>;
	secretValues(use?: SecretUse): Promise<string[]>;
	exportValues(project: ProjectRef): Promise<string[]>;
	expandEnv(
		values: Record<string, string>,
		use?: SecretUse,
	): Promise<ExpandedEnv>;
	onSecretsChange(listener: () => void): () => void;
	secretEnv(names: readonly string[], use?: SecretUse): Promise<SecretEnv>;
};

type Secrets = ReturnType<typeof wireSecrets>;

export type SecretEdits = Pick<
	Secrets,
	| "listSecrets"
	| "saveSecret"
	| "removeSecret"
	| "moveSecret"
	| "saveProjectSecret"
	| "removeProjectSecret"
	| "moveSecretToProject"
	| "moveSecretFromProject"
	| "saveSpaceSecret"
	| "removeSpaceSecret"
	| "moveSecretToSpace"
	| "moveSecretFromSpace"
>;

export type Connections = ConnectionStore & {
	expandConnectionForTest: ReturnType<typeof expandConnectionForTest>;
	secretEdits: SecretEdits;
};

export function wireConnections(options: {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	access: Pick<Access, "openSpace">;
	document: DeviceDocument;
	env: Readonly<Record<string, string | undefined>>;
	secrets: SecretBackend;
	personal?: () => PersonalSecrets | null;
	host?: () => boolean;
	projects?: () => ProjectSecrets | null;
	now?: () => number;
}): Connections {
	const { document } = options;
	const saved = yjsSavedConnections(document);
	const secrets = wireSecrets({
		computerAccess: options.computerAccess,
		access: options.access,
		document,
		env: options.env,
		computer: options.secrets,
		references: { usedBy: () => referencesByName(saved.read().values()) },
		...(options.personal ? { personal: options.personal } : {}),
		...(options.projects ? { projects: options.projects } : {}),
		...(options.host ? { host: options.host } : {}),
		...(options.now ? { now: options.now } : {}),
	});
	const write = writeConnection({ saved, secrets, now: timeNow });
	const expand = expandConnections({ saved, secrets });
	const expandForTest = expandConnectionForTest({ saved, secrets });
	const view = (name: string) => {
		const found = saved.read().get(name);
		return found ? withVariables(found, secrets.secretSource) : null;
	};
	return {
		async load() {},
		names: () => new Set(saved.read().keys()),
		list: () =>
			[...saved.read().values()]
				.sort((a, b) => a.name.localeCompare(b.name))
				.map((c) => withVariables(c, secrets.secretSource)),
		get: view,
		save: write,
		remove: (name) => saved.remove(name),
		secrets: (actor, named = []) => secrets.listSecrets(actor, { named }),
		secret: (name, use) => secrets.readSecret({ name, use }),
		webhookSecret: (name, project) =>
			secrets.readWebhookSecret({ name, project }),
		secretSource: secrets.secretSource,
		setSecret: (name, value, scope) =>
			secrets.saveSecret(NIGHT_SHIFT, { name, value, scope }),
		removeSecret: (name, scope) =>
			secrets.removeSecret(NIGHT_SHIFT, { name, scope }),
		moveSecret: (name, to) => secrets.moveSecret(NIGHT_SHIFT, { name, to }),
		moveToProject: (name, from, project, personId) =>
			secrets.moveSecretToProject(
				{ personId, door: "command" },
				{ name, from, project },
			),
		projectSecrets: (actor, project) =>
			secrets.listProjectSecrets(actor, { project }),
		spaceSecrets: (actor, spaceId) =>
			secrets.listSpaceSecrets(actor, { spaceId }),
		mcpServersFor: (node, use) => expand({ node, use }),
		expandForTest,
		expandEnv: (values, use) => secrets.expandSecretReferences({ values, use }),
		secretEnv: (names, use) => secrets.readSecretEnv({ names, use }),
		onSecretsChange: (listener) => secrets.onSecretsChange(listener),
		secretValues: (use) => secrets.listSecretValues({ use }),
		exportValues: (project) => secrets.listExportValues({ project }),
		expandConnectionForTest: expandForTest,
		secretEdits: {
			listSecrets: secrets.listSecrets,
			saveSecret: secrets.saveSecret,
			removeSecret: secrets.removeSecret,
			moveSecret: secrets.moveSecret,
			saveProjectSecret: secrets.saveProjectSecret,
			removeProjectSecret: secrets.removeProjectSecret,
			moveSecretToProject: secrets.moveSecretToProject,
			moveSecretFromProject: secrets.moveSecretFromProject,
			saveSpaceSecret: secrets.saveSpaceSecret,
			removeSpaceSecret: secrets.removeSpaceSecret,
			moveSecretToSpace: secrets.moveSecretToSpace,
			moveSecretFromSpace: secrets.moveSecretFromSpace,
		},
	};
}
