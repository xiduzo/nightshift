import type { HostCalls } from "../../calls";
import type { SpaceSecretStore } from "../../kept";
import {
	atKeeper,
	type NamedSecret,
	namedSecrets,
	settersOf,
	spaceAccess,
} from "../domain/project-secrets";
import type { KeeperSpaces, Members, RoleRules } from "./ports";

export type ListSpaceSecretsPorts = {
	spaces: KeeperSpaces;
	members: Pick<Members, "roleIn" | "names">;
	rules: RoleRules;
	spaceStore: Pick<SpaceSecretStore, "list">;
	calls: Pick<HostCalls, "ask">;
	ownerId: string;
	deadlineMs: number;
};

export type ListSpaceSecrets = { spaceId: string; personId: string };

export const listSpaceSecrets =
	(ports: ListSpaceSecretsPorts) =>
	async (request: ListSpaceSecrets): Promise<NamedSecret[]> => {
		const { spaceId, personId } = request;
		return atKeeper(
			await ports.spaces.hostOf(spaceId),
			{ personId, ownerId: ports.ownerId },
			async () => {
				await spaceAccess(
					ports.spaces.hostOf,
					spaceId,
					{ roleIn: (id) => ports.members.roleIn(personId, id), saves: false },
					ports.rules,
				);
				const kept = await ports.spaceStore.list(spaceId);
				return namedSecrets(kept, await ports.members.names(settersOf(kept)));
			},
			(hostId) =>
				ports.calls.ask(
					hostId,
					(client) => client.spaceSecrets.list({ spaceId }),
					{
						deadlineMs: ports.deadlineMs,
					},
				),
		);
	};
