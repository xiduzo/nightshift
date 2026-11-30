import type { Caller } from "../../../contract";
import type { SpaceSecretStore } from "../../kept";
import {
	type NamedSecret,
	namedSecrets,
	settersOf,
	spaceAccess,
} from "../domain/project-secrets";
import type { KeeperSpaces, Members, RoleRules } from "./ports";

export type ListKeptSpaceSecretsPorts = {
	spaces: KeeperSpaces;
	rules: RoleRules;
	spaceStore: Pick<SpaceSecretStore, "list">;
	members: Pick<Members, "names">;
};

export type ListKeptSpaceSecrets = { spaceId: string };

export const listKeptSpaceSecrets =
	(ports: ListKeptSpaceSecretsPorts) =>
	async (
		caller: Caller,
		request: ListKeptSpaceSecrets,
	): Promise<NamedSecret[]> => {
		const { spaceId } = request;
		await spaceAccess(
			ports.spaces.hostOf,
			spaceId,
			{ roleIn: caller.roleIn, saves: false },
			ports.rules,
		);
		const kept = await ports.spaceStore.list(spaceId);
		return namedSecrets(kept, await ports.members.names(settersOf(kept)));
	};
