import type { HostCalls } from "../../calls";
import type { SpaceSecretStore } from "../../kept";
import { atKeeper, spaceAccess } from "../domain/project-secrets";
import type { KeeperSpaces, Members, RoleRules } from "./ports";

export type RemoveSpaceSecretPorts = {
	spaces: KeeperSpaces;
	members: Pick<Members, "roleIn">;
	rules: RoleRules;
	spaceStore: Pick<SpaceSecretStore, "remove">;
	calls: Pick<HostCalls, "ask">;
	ownerId: string;
	deadlineMs: number;
};

export type RemoveSpaceSecret = {
	spaceId: string;
	name: string;
	personId: string;
};

export const removeSpaceSecret =
	(ports: RemoveSpaceSecretPorts) =>
	async (request: RemoveSpaceSecret): Promise<void> => {
		const { spaceId, personId } = request;
		return atKeeper(
			await ports.spaces.hostOf(spaceId),
			{ personId, ownerId: ports.ownerId },
			async () => {
				await spaceAccess(
					ports.spaces.hostOf,
					spaceId,
					{ roleIn: (id) => ports.members.roleIn(personId, id), saves: true },
					ports.rules,
				);
				return ports.spaceStore.remove(spaceId, request.name);
			},
			(hostId) =>
				ports.calls.ask(
					hostId,
					(client) =>
						client.spaceSecrets.remove({ spaceId, name: request.name }),
					{
						deadlineMs: ports.deadlineMs,
					},
				),
		);
	};
