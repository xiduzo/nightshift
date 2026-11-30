import type { HostCalls } from "../../calls";
import type { ProjectSecretStore } from "../../kept";
import {
	atKeeper,
	type ProjectAt,
	projectAccess,
} from "../domain/project-secrets";
import type { EnginePlaces, KeeperSpaces, Members, RoleRules } from "./ports";

export type SaveProjectSecretPorts = {
	spaces: KeeperSpaces;
	places: Pick<EnginePlaces, "spaceOf">;
	members: Pick<Members, "roleIn">;
	rules: RoleRules;
	store: Pick<ProjectSecretStore, "set">;
	calls: Pick<HostCalls, "ask">;
	ownerId: string;
	deadlineMs: number;
};

export type SaveProjectSecret = {
	project: ProjectAt;
	name: string;
	value: string;
	personId: string;
};

export const saveProjectSecret =
	(ports: SaveProjectSecretPorts) =>
	async (request: SaveProjectSecret): Promise<void> => {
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
				return ports.store.set(at, request.name, request.value, personId);
			},
			(hostId) =>
				ports.calls.ask(
					hostId,
					(client) =>
						client.projectSecrets.set({
							...at,
							name: request.name,
							value: request.value,
						}),
					{
						deadlineMs: ports.deadlineMs,
					},
				),
		);
	};
