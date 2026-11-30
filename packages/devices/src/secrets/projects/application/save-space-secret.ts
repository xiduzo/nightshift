import type { HostCalls } from "../../calls";
import type { SpaceSecretStore } from "../../kept";
import { atKeeper, spaceAccess } from "../domain/project-secrets";
import type { KeeperSpaces, Members, RoleRules } from "./ports";

export type SaveSpaceSecretPorts = {
	spaces: KeeperSpaces;
	members: Pick<Members, "roleIn">;
	rules: RoleRules;
	spaceStore: Pick<SpaceSecretStore, "set">;
	calls: Pick<HostCalls, "ask">;
	ownerId: string;
	deadlineMs: number;
};

export type SaveSpaceSecret = {
	spaceId: string;
	name: string;
	value: string;
	personId: string;
};

export const saveSpaceSecret =
	(ports: SaveSpaceSecretPorts) =>
	async (request: SaveSpaceSecret): Promise<void> => {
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
				return ports.spaceStore.set(
					spaceId,
					request.name,
					request.value,
					personId,
				);
			},
			(hostId) =>
				ports.calls.ask(
					hostId,
					(client) =>
						client.spaceSecrets.set({
							spaceId,
							name: request.name,
							value: request.value,
						}),
					{
						deadlineMs: ports.deadlineMs,
					},
				),
		);
	};
