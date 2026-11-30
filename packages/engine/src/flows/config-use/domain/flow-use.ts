import {
	everyProfileOf,
	flowConfigUse,
	flowSecrets,
	type ProjectFlowMap,
	type Schedule,
	webhookSecretName,
} from "@nightshift/flows";

export type FlowRef = {
	projectId: string;
	projectName: string;
	flowName: string;
};

export type FlowUse = {
	connections: Map<string, FlowRef[]>;
	clis: Map<string, FlowRef[]>;
	webhooks: Map<string, FlowRef[]>;
	secrets: Map<string, FlowRef[]>;
	profiles: Map<string, (FlowRef & { nodeIds: string[] })[]>;
	profileFlows: Map<string, FlowRef[]>;
};

export function profileUseKey(deviceId: string, profileId: string): string {
	return `${deviceId}/${profileId}`;
}

type ScheduleUse = Pick<Schedule, "flow" | "webhook">;

export type SpaceFlowReader = {
	listProjects(): Promise<{ id: string; name: string }[]>;
	flows: { map(projectId: string): Promise<ProjectFlowMap> };
	listSchedules(projectId: string): Promise<{
		schedules: readonly ScheduleUse[];
	}>;
};

export type ProjectFlowFacts = {
	project: { id: string; name: string };
	schedules: readonly ScheduleUse[];
	flows: ProjectFlowMap;
};

export async function readSpaceFlows(
	space: SpaceFlowReader,
): Promise<ProjectFlowFacts[]> {
	const facts: ProjectFlowFacts[] = [];
	for (const project of await space.listProjects()) {
		const listed = await space
			.listSchedules(project.id)
			.catch(() => ({ schedules: [] }));
		const flows: ProjectFlowMap = await space.flows
			.map(project.id)
			.catch(() => ({}));
		facts.push({ project, schedules: listed.schedules, flows });
	}
	return facts;
}

export function flowUse(projects: readonly ProjectFlowFacts[]): FlowUse {
	const connections = new Map<string, FlowRef[]>();
	const clis = new Map<string, FlowRef[]>();
	const secrets = new Map<string, FlowRef[]>();
	const profiles = new Map<string, (FlowRef & { nodeIds: string[] })[]>();
	const profileFlows = new Map<string, FlowRef[]>();
	const webhooks = new Map<string, FlowRef[]>();
	for (const { project, schedules, flows } of projects) {
		for (const { flow, webhook } of schedules) {
			const name = webhookSecretName(webhook?.secret ?? "");
			if (name === null || !flow) continue;
			webhooks.set(name, [
				...(webhooks.get(name) ?? []),
				{ projectId: project.id, projectName: project.name, flowName: flow },
			]);
		}
		for (const [flowName, flow] of Object.entries(flows)) {
			if (!flow) continue;
			const ref = {
				projectId: project.id,
				projectName: project.name,
				flowName,
			};
			const reach = { flows, name: flowName };
			const named = flowConfigUse(flow, reach);
			for (const name of named.connections) add(connections, name, ref);
			for (const name of named.clis) add(clis, name, ref);
			for (const profile of named.profiles) {
				add(profileFlows, profileUseKey(profile.device, profile.profile), ref);
			}
			for (const name of flowSecrets(flow, reach)) add(secrets, name, ref);
			const byProfile = new Map<string, string[]>();
			for (const node of flow.nodes) {
				for (const profile of everyProfileOf(node)) {
					const key = profileUseKey(profile.device, profile.profile);
					const ids = byProfile.get(key) ?? [];
					if (!ids.includes(node.id)) byProfile.set(key, [...ids, node.id]);
				}
			}
			for (const [name, nodeIds] of byProfile) {
				profiles.set(name, [
					...(profiles.get(name) ?? []),
					{ ...ref, nodeIds },
				]);
			}
		}
	}
	return { connections, clis, webhooks, secrets, profiles, profileFlows };
}

function add(map: Map<string, FlowRef[]>, key: string, ref: FlowRef): void {
	map.set(key, [...(map.get(key) ?? []), ref]);
}
