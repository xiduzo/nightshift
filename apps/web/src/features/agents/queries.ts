import {
	createOfferQueries,
	createOllamaQueries,
	createSettingsQueries,
} from "@nightshift/client";
import type { BuiltinAgentId } from "@nightshift/flows";
import type {
	AgentProfileRow,
	AgentSetupJob,
	AgentSetupStatus,
	CheckTarget,
	DeciderSetupJob,
	DeciderSetupStatus,
	HarnessRowName,
	ModelProfileRow,
	ProfileRow,
} from "@/shared/api";
import { client, orpc } from "@/shared/api";

export const settingsQueries = createSettingsQueries(orpc);

export const settingsMutations = {
	save: settingsQueries.save,
};

export const ollamaQueries = createOllamaQueries(orpc);

export const ollamaMutations = {
	pull: ollamaQueries.pull,
};

export const profileQueries = {
	list: () => orpc.profiles.list.queryOptions(),
	agents: () => ({
		...orpc.profiles.list.queryOptions(),
		select: (rows: ProfileRow[]) =>
			rows.filter((p): p is AgentProfileRow => "harness" in p),
	}),
	models: () => ({
		...orpc.profiles.list.queryOptions(),
		select: (rows: ProfileRow[]) =>
			rows.filter((p): p is ModelProfileRow => "decider" in p),
	}),
};

export const profileMutations = {
	save: orpc.profiles.save.mutationOptions,
	remove: orpc.profiles.remove.mutationOptions,
};

export const offerQueries = createOfferQueries(orpc);

export const offerMutations = {
	make: orpc.offers.make.mutationOptions,
	withdraw: orpc.offers.withdraw.mutationOptions,
};

export const harnessQueries = {
	list: () => orpc.harnesses.list.queryOptions(),
	models: (harness: HarnessRowName) =>
		orpc.harnesses.models.queryOptions({ input: { harness } }),
	skills: (harness: HarnessRowName, projectId: string) =>
		orpc.harnesses.skills.queryOptions({ input: { harness, projectId } }),
};

export const harnessMutations = {
	add: orpc.harnesses.add.mutationOptions,
	remove: orpc.harnesses.remove.mutationOptions,
	saveCustom: orpc.harnesses.saveCustom.mutationOptions,
};

export const connectionQueries = {
	list: () => orpc.connections.list.queryOptions(),
	check: (target: CheckTarget) =>
		orpc.connections.check.queryOptions({ input: { target } }),
	tools: (name: string) =>
		orpc.connections.tools.queryOptions({ input: { name } }),
};

export const connectionMutations = {
	save: orpc.connections.save.mutationOptions,
	remove: orpc.connections.remove.mutationOptions,
	test: orpc.connections.test.mutationOptions,
	setSecret: orpc.connections.setSecret.mutationOptions,
	removeSecret: orpc.connections.removeSecret.mutationOptions,
	moveSecret: orpc.connections.moveSecret.mutationOptions,
};

export const projectSecretQueries = {
	list: (projectId: string) =>
		orpc.projects.secrets.queryOptions({ input: { projectId } }),
};

export const projectSecretMutations = {
	set: orpc.projects.setSecret.mutationOptions,
	remove: orpc.projects.removeSecret.mutationOptions,
	moveOut: orpc.projects.moveSecretOut.mutationOptions,
	moveIn: orpc.projects.moveSecretIn.mutationOptions,
	moveFromDevice: orpc.projects.moveSecretFromDevice.mutationOptions,
};

export const spaceSecretQueries = {
	list: () => orpc.projects.spaceSecrets.queryOptions(),
};

export const spaceSecretMutations = {
	moveIn: orpc.projects.moveSecretToSpace.mutationOptions,
};

export type SharedSecretActions = {
	set(input: { name: string; value: string }): Promise<void>;
	remove(input: { name: string }): Promise<void>;
	moveOut(input: { name: string; to: "personal" | "computer" }): Promise<void>;
};

export const projectSecretActions = (
	projectId: string,
): SharedSecretActions => ({
	set: (input) => client.projects.setSecret({ projectId, ...input }),
	remove: (input) => client.projects.removeSecret({ projectId, ...input }),
	moveOut: (input) => client.projects.moveSecretOut({ projectId, ...input }),
});

export const spaceSecretActions: SharedSecretActions = {
	set: (input) => client.projects.setSpaceSecret(input),
	remove: (input) => client.projects.removeSpaceSecret(input),
	moveOut: (input) => client.projects.moveSecretFromSpace(input),
};

export const cliToolQueries = {
	list: () => orpc.cliTools.list.queryOptions(),
	check: (name: string) =>
		orpc.cliTools.check.queryOptions({ input: { name } }),
	programs: () => orpc.cliTools.programs.queryOptions(),
};

export const cliToolMutations = {
	save: orpc.cliTools.save.mutationOptions,
	remove: orpc.cliTools.remove.mutationOptions,
	signIn: orpc.cliTools.signIn.mutationOptions,
};

export const programQueries = {
	found: () => orpc.programs.found.queryOptions(),
};

export const programMutations = {
	setUp: orpc.programs.setUp.mutationOptions,
};

export const otherDeviceQueries = {
	list: () => orpc.devices.others.queryOptions(),
};

export const otherDeviceMutations = {
	moveSecret: orpc.devices.moveSecret.mutationOptions,
};

export const deciderQueries = {
	list: () => orpc.deciders.list.queryOptions(),
};

export const deciderMutations = {
	modelsAt: orpc.deciders.modelsAt.mutationOptions,
};

const SETUP_RUNNING: ReadonlySet<AgentSetupJob["state"]> = new Set([
	"installing",
	"checking",
	"signing-in",
	"code-needed",
]);

const SETUP_POLL_MS = 1_000;

export const agentSetupQueries = {
	status: () => ({
		...orpc.agentSetup.status.queryOptions(),
		refetchInterval: (query: { state: { data?: AgentSetupStatus } }) =>
			query.state.data?.agents.some((agent) =>
				SETUP_RUNNING.has(agent.job.state),
			)
				? SETUP_POLL_MS
				: false,
	}),
};

export const agentSetupMutations = {
	install: orpc.agentSetup.install.mutationOptions,
	signIn: orpc.agentSetup.signIn.mutationOptions,
	sendCode: orpc.agentSetup.sendCode.mutationOptions,
	cancel: orpc.agentSetup.cancel.mutationOptions,
};

const DECIDER_RUNNING: ReadonlySet<DeciderSetupJob["state"]> = new Set([
	"installing",
	"starting",
	"downloading",
]);

export const deciderSetupQueries = {
	status: () => ({
		...orpc.deciderSetup.status.queryOptions(),
		refetchInterval: (query: { state: { data?: DeciderSetupStatus } }) =>
			query.state.data && DECIDER_RUNNING.has(query.state.data.job.state)
				? SETUP_POLL_MS
				: false,
	}),
};

export const deciderSetupMutations = {
	installOllama: orpc.deciderSetup.installOllama.mutationOptions,
	useLocal: orpc.deciderSetup.useLocal.mutationOptions,
	useTypesafe: orpc.deciderSetup.useTypesafe.mutationOptions,
	cancel: orpc.deciderSetup.cancel.mutationOptions,
};

export const builtinQueries = {
	agents: () => orpc.assistant.agents.queryOptions(),
	check: (agent: BuiltinAgentId) =>
		orpc.assistant.check.queryOptions({
			input: { agent },
			enabled: false,
			staleTime: Number.POSITIVE_INFINITY,
			gcTime: Number.POSITIVE_INFINITY,
			retry: false,
			meta: { quietErrors: true },
		}),
};
