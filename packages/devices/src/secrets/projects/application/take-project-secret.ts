import { hostAnswer, takenSecretSchema } from "../../../contract";
import type { HostCalls } from "../../calls";
import type { ProjectSecretStore } from "../../kept";
import {
	atKeeper,
	type ProjectAt,
	projectAccess,
} from "../domain/project-secrets";
import type { EnginePlaces, KeeperSpaces, Members, RoleRules } from "./ports";

export type TakeProjectSecretPorts = {
	spaces: KeeperSpaces;
	places: Pick<EnginePlaces, "spaceOf">;
	members: Pick<Members, "roleIn">;
	rules: RoleRules;
	store: Pick<ProjectSecretStore, "values">;
	calls: Pick<HostCalls, "ask">;
	ownerId: string;
	deadlineMs: number;
};

export type TakeProjectSecret = {
	project: ProjectAt;
	name: string;
	personId: string;
};

export const takeProjectSecret =
	(ports: TakeProjectSecretPorts) =>
	async (request: TakeProjectSecret): Promise<string | null> => {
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
				return (
					(await ports.store.values(at.projectId, [request.name]))[
						request.name
					] ?? null
				);
			},
			async (hostId) =>
				hostAnswer(
					takenSecretSchema,
					await ports.calls.ask(
						hostId,
						(client) =>
							client.projectSecrets.take({ ...at, name: request.name }),
						{ deadlineMs: ports.deadlineMs },
					),
				),
		);
	};
