import type { Caller } from "../../../contract";
import type { ProjectSecretStore } from "../../kept";
import { type ProjectAt, projectAccess } from "../domain/project-secrets";
import type { EnginePlaces, KeeperSpaces, RoleRules } from "./ports";

export type TakeKeptProjectSecretPorts = {
	places: Pick<EnginePlaces, "spaceOf">;
	spaces: KeeperSpaces;
	rules: RoleRules;
	store: Pick<ProjectSecretStore, "values">;
};

export type TakeKeptProjectSecret = ProjectAt & { name: string };

const mayChange = (
	ports: TakeKeptProjectSecretPorts,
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

export const takeKeptProjectSecret =
	(ports: TakeKeptProjectSecretPorts) =>
	async (
		caller: Caller,
		request: TakeKeptProjectSecret,
	): Promise<string | null> => {
		const { name, ...at } = request;
		await mayChange(ports, caller, at);
		return (await ports.store.values(at.projectId, [name]))[name] ?? null;
	};
