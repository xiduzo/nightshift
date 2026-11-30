import type { HostCalls } from "../../calls";
import type { ProjectSecretStore } from "../../kept";
import {
	atKeeper,
	type ProjectAt,
	projectAccess,
} from "../domain/project-secrets";
import type { EnginePlaces, KeeperSpaces, Members, RoleRules } from "./ports";

export type RemoveProjectSecretPorts = {
	spaces: KeeperSpaces;
	places: Pick<EnginePlaces, "spaceOf">;
	members: Pick<Members, "roleIn">;
	rules: RoleRules;
	store: Pick<ProjectSecretStore, "remove">;
	calls: Pick<HostCalls, "ask">;
	ownerId: string;
	deadlineMs: number;
};

export type RemoveProjectSecret = {
	project: ProjectAt;
	name: string;
	personId: string;
};

export const removeProjectSecret =
	(ports: RemoveProjectSecretPorts) =>
	async (request: RemoveProjectSecret): Promise<void> => {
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
						saves: true,
					},
					ports.rules,
				);
				return ports.store.remove(at.projectId, request.name);
			},
			(hostId) =>
				ports.calls.ask(
					hostId,
					(client) =>
						client.projectSecrets.remove({ ...at, name: request.name }),
					{
						deadlineMs: ports.deadlineMs,
					},
				),
		);
	};
