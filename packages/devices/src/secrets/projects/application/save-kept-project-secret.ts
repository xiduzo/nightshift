import type { Caller } from "../../../contract";
import type { ProjectSecretStore } from "../../kept";
import { type ProjectAt, projectAccess } from "../domain/project-secrets";
import type { EnginePlaces, KeeperSpaces, RoleRules } from "./ports";

export type SaveKeptProjectSecretPorts = {
	places: Pick<EnginePlaces, "spaceOf">;
	spaces: KeeperSpaces;
	rules: RoleRules;
	store: Pick<ProjectSecretStore, "set">;
};

export type SaveKeptProjectSecret = ProjectAt & { name: string; value: string };

const mayChange = (
	ports: SaveKeptProjectSecretPorts,
	caller: Caller,
	at: ProjectAt,
): Promise<void> =>
	projectAccess(
		ports.places.spaceOf,
		ports.spaces.hostOf,
		at,
		{ roleIn: caller.roleIn, saves: true },
		ports.rules,
	);

export const saveKeptProjectSecret =
	(ports: SaveKeptProjectSecretPorts) =>
	async (caller: Caller, request: SaveKeptProjectSecret): Promise<void> => {
		const { name, value, ...at } = request;
		await mayChange(ports, caller, at);
		await ports.store.set(at, name, value, caller.personId);
	};
