import type { Caller } from "../../../contract";
import type { SpaceSecretStore } from "../../kept";
import { spaceAccess } from "../domain/project-secrets";
import type { KeeperSpaces, RoleRules } from "./ports";

export type SaveKeptSpaceSecretPorts = {
	spaces: KeeperSpaces;
	rules: RoleRules;
	spaceStore: Pick<SpaceSecretStore, "set">;
};

export type SaveKeptSpaceSecret = {
	spaceId: string;
	name: string;
	value: string;
};

export const saveKeptSpaceSecret =
	(ports: SaveKeptSpaceSecretPorts) =>
	async (caller: Caller, request: SaveKeptSpaceSecret): Promise<void> => {
		const { spaceId } = request;
		await spaceAccess(
			ports.spaces.hostOf,
			spaceId,
			{ roleIn: caller.roleIn, saves: true },
			ports.rules,
		);
		await ports.spaceStore.set(
			spaceId,
			request.name,
			request.value,
			caller.personId,
		);
	};
