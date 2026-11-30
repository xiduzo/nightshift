import type { HostCalls } from "../../calls";
import type { ProjectSecretStore } from "../../kept";
import {
	atKeeper,
	type NamedSecret,
	namedSecrets,
	type ProjectAt,
	projectAccess,
	settersOf,
} from "../domain/project-secrets";
import type { EnginePlaces, KeeperSpaces, Members, RoleRules } from "./ports";

export type ListProjectSecretsPorts = {
	spaces: KeeperSpaces;
	places: Pick<EnginePlaces, "spaceOf">;
	members: Pick<Members, "roleIn" | "names">;
	rules: RoleRules;
	store: Pick<ProjectSecretStore, "list">;
	calls: Pick<HostCalls, "ask">;
	ownerId: string;
	deadlineMs: number;
};

export type ListProjectSecrets = { project: ProjectAt; personId: string };

export const listProjectSecrets =
	(ports: ListProjectSecretsPorts) =>
	async (request: ListProjectSecrets): Promise<NamedSecret[]> => {
		const { project: at, personId } = request;
		return atKeeper(
			await ports.spaces.hostOf(at.spaceId),
			{ personId, ownerId: ports.ownerId },
			async () => {
				await projectAccess(
					ports.places.spaceOf,
					ports.spaces.hostOf,
					at,
					{
						roleIn: (spaceId) => ports.members.roleIn(personId, spaceId),
						saves: false,
					},
					ports.rules,
				);
				const kept = await ports.store.list(at.projectId);
				return namedSecrets(kept, await ports.members.names(settersOf(kept)));
			},
			(hostId) =>
				ports.calls.ask(hostId, (client) => client.projectSecrets.list(at), {
					deadlineMs: ports.deadlineMs,
				}),
		);
	};
