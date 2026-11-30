import { Refusal } from "@nightshift/refusal";
import type { ProjectSecretName } from "../../../secrets";
import type {
	CliToolStore,
	ConnectionStore,
	ProfileStore,
} from "../../../settings";
import { type FlowRef, flowUse, readSpaceFlows } from "../domain/flow-use";
import {
	type Asker,
	type SecretOwner,
	secretUsers,
} from "../domain/secret-users";
import type { SpaceViews, ThisDevice, ToolLogins } from "./ports";

export type ListSharedSecretUsePorts = {
	device: ThisDevice;
	spaces: SpaceViews;
	connections: Pick<
		ConnectionStore,
		"list" | "secrets" | "projectSecrets" | "spaceSecrets"
	>;
	cliTools: Pick<CliToolStore, "list">;
	profiles: Pick<ProfileStore, "list">;
	logins: ToolLogins;
};

export type SharedSecretInUse = ProjectSecretName & {
	flows: string[];
	tools: string[];
	webhooks: string[];
};

export const listSharedSecretUse =
	(ports: ListSharedSecretUsePorts) =>
	async (request: {
		at: Asker;
		owner: SecretOwner;
	}): Promise<SharedSecretInUse[] | null> => {
		const { at, owner } = request;
		let listed: ProjectSecretName[];
		try {
			listed =
				owner === "space"
					? await ports.connections.spaceSecrets(at.actor, at.spaceId)
					: await ports.connections.projectSecrets(at.actor, {
							spaceId: at.spaceId,
							projectId: owner.projectId,
						});
		} catch (error) {
			if (error instanceof Refusal && error.kind === "unavailable") {
				return null;
			}
			throw error;
		}
		const use = flowUse(await readSpaceFlows(ports.spaces.open(at)));
		const users = secretUsers(
			{
				deviceId: ports.device.id,
				profiles: ports.profiles.list(),
				connections: ports.connections.list(),
				tools: ports.cliTools.list().map((tool) => ({
					name: tool.name,
					logins: tool.login ? ports.logins.references(tool.login) : [],
				})),
			},
			use,
		);
		const names = (flows: readonly FlowRef[]) =>
			[
				...new Set(
					flows
						.filter(
							(flow) => owner === "space" || flow.projectId === owner.projectId,
						)
						.map((flow) => flow.flowName),
				),
			].sort();
		return listed.map((secret) => {
			const of = users.of(secret.name);
			return {
				...secret,
				flows: names(of.flows),
				tools: [...of.tools].sort(),
				webhooks: names(of.webhooks),
			};
		});
	};
