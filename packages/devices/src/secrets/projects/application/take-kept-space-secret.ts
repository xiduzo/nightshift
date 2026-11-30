import type { Caller } from "../../../contract";
import type { SpaceSecretStore } from "../../kept";
import { spaceAccess } from "../domain/project-secrets";
import type { KeeperSpaces, RoleRules } from "./ports";

export type TakeKeptSpaceSecretPorts = {
	spaces: KeeperSpaces;
	rules: RoleRules;
	spaceStore: Pick<SpaceSecretStore, "values">;
};

export type TakeKeptSpaceSecret = { spaceId: string; name: string };

export const takeKeptSpaceSecret =
	(ports: TakeKeptSpaceSecretPorts) =>
	async (
		caller: Caller,
		request: TakeKeptSpaceSecret,
	): Promise<string | null> => {
		const { spaceId } = request;
		await spaceAccess(
			ports.spaces.hostOf,
			spaceId,
			{ roleIn: caller.roleIn, saves: true },
			ports.rules,
		);
		const { name } = request;
		return (await ports.spaceStore.values(spaceId, [name]))[name] ?? null;
	};
