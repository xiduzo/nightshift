import type { Caller } from "../../../contract";
import type { SpaceSecretStore } from "../../kept";
import { spaceAccess } from "../domain/project-secrets";
import type { KeeperSpaces, RoleRules } from "./ports";

export type RemoveKeptSpaceSecretPorts = {
	spaces: KeeperSpaces;
	rules: RoleRules;
	spaceStore: Pick<SpaceSecretStore, "remove">;
};

export type RemoveKeptSpaceSecret = { spaceId: string; name: string };

export const removeKeptSpaceSecret =
	(ports: RemoveKeptSpaceSecretPorts) =>
	async (caller: Caller, request: RemoveKeptSpaceSecret): Promise<void> => {
		const { spaceId } = request;
		await spaceAccess(
			ports.spaces.hostOf,
			spaceId,
			{ roleIn: caller.roleIn, saves: true },
			ports.rules,
		);
		await ports.spaceStore.remove(spaceId, request.name);
	};
