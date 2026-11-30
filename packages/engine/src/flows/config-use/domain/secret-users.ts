import {
	isAgentProfile,
	type Profile,
	profileSecrets,
} from "@nightshift/flows";
import type { PersonActor } from "../../../contract";
import { type FlowRef, type FlowUse, profileUseKey } from "./flow-use";

export type Asker = { spaceId: string; actor: PersonActor };

export type SecretOwner = { projectId: string } | "space";

export type ConnectionNames = {
	name: string;
	variables: readonly { name: string }[];
};

export type ToolNames = { name: string; logins: readonly string[] };

export type ProfileNames = Profile & { id: string };

export type SecretUsersOf = {
	flows: FlowRef[];
	tools: readonly string[];
	webhooks: readonly FlowRef[];
};

export function secretUsers(
	here: {
		deviceId: string;
		connections: readonly ConnectionNames[];
		tools: readonly ToolNames[];
		profiles: readonly ProfileNames[];
	},
	use: FlowUse,
): { named: string[]; of(name: string): SecretUsersOf } {
	const through = useThroughProfiles(here.profiles, use, here.deviceId);
	const connectionsBySecret: FlowsByName = new Map();
	for (const connection of here.connections) {
		const flows = [
			...(use.connections.get(connection.name) ?? []),
			...(through.connections.get(connection.name) ?? []),
		];
		const names = new Set(connection.variables.map((v) => v.name));
		for (const name of names) add(connectionsBySecret, name, flows);
	}
	const toolsBySecret = new Map<string, string[]>();
	const toolFlows: FlowsByName = new Map();
	for (const tool of here.tools) {
		const flows = [
			...(use.clis.get(tool.name) ?? []),
			...(through.clis.get(tool.name) ?? []),
		];
		for (const name of tool.logins) {
			toolsBySecret.set(name, [...(toolsBySecret.get(name) ?? []), tool.name]);
			add(toolFlows, name, flows);
		}
	}
	return {
		named: [
			...use.secrets.keys(),
			...through.secrets.keys(),
			...use.webhooks.keys(),
			...toolsBySecret.keys(),
		],
		of: (name) => ({
			flows: eachOnce([
				...(use.secrets.get(name) ?? []),
				...(through.secrets.get(name) ?? []),
				...(connectionsBySecret.get(name) ?? []),
				...(toolFlows.get(name) ?? []),
			]),
			tools: toolsBySecret.get(name) ?? [],
			webhooks: use.webhooks.get(name) ?? [],
		}),
	};
}

function useThroughProfiles(
	profiles: readonly ProfileNames[],
	use: Pick<FlowUse, "profileFlows">,
	deviceId: string,
): {
	connections: ReadonlyMap<string, readonly FlowRef[]>;
	clis: ReadonlyMap<string, readonly FlowRef[]>;
	secrets: ReadonlyMap<string, readonly FlowRef[]>;
} {
	const connections: FlowsByName = new Map();
	const clis: FlowsByName = new Map();
	const secrets: FlowsByName = new Map();
	for (const profile of profiles) {
		const flows =
			use.profileFlows.get(profileUseKey(deviceId, profile.id)) ?? [];
		if (isAgentProfile(profile)) {
			for (const name of profile.connections) add(connections, name, flows);
			for (const name of profile.clis) add(clis, name, flows);
		}
		for (const name of profileSecrets(profile)) add(secrets, name, flows);
	}
	return { connections, clis, secrets };
}

export function sharedNames(read: {
	space(): Promise<readonly { name: string }[]>;
	project(projectId: string): Promise<readonly { name: string }[]>;
}): (projectId: string) => Promise<ReadonlySet<string> | null> {
	let space: Promise<readonly { name: string }[] | null> | undefined;
	return async (projectId) => {
		space ??= read.space().then(
			(names) => names,
			() => null,
		);
		const project = await read.project(projectId).then(
			(names) => names,
			() => null,
		);
		const shared = await space;
		if (project === null || shared === null) return null;
		return new Set([...project, ...shared].map((secret) => secret.name));
	};
}

export async function coverage(
	namesOf: (projectId: string) => Promise<ReadonlySet<string> | null>,
	flows: readonly FlowRef[],
): Promise<ReadonlyMap<string, ReadonlySet<string>>> {
	const projectIds = new Set(flows.map((flow) => flow.projectId));
	return new Map(
		await Promise.all(
			[...projectIds].map(
				async (id) => [id, (await namesOf(id)) ?? new Set<string>()] as const,
			),
		),
	);
}

export function profilesNaming(
	profiles: readonly ProfileNames[],
	pick: (profile: { connections: string[]; clis: string[] }) => string[],
	name: string,
): string[] {
	return profiles
		.filter((p) => isAgentProfile(p) && pick(p).includes(name))
		.map((p) => p.name);
}

type FlowsByName = Map<string, FlowRef[]>;

function add(map: FlowsByName, name: string, flows: readonly FlowRef[]): void {
	if (flows.length > 0) map.set(name, [...(map.get(name) ?? []), ...flows]);
}

function eachOnce(flows: readonly FlowRef[]): FlowRef[] {
	const seen = new Set<string>();
	return flows.filter((flow) => {
		const key = JSON.stringify([flow.projectId, flow.flowName]);
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}
