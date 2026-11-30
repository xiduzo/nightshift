import { hostAnswer, takenSecretSchema } from "../../../contract";
import type { HostCalls } from "../../calls";
import type { SpaceSecretStore } from "../../kept";
import { atKeeper, spaceAccess } from "../domain/project-secrets";
import type { KeeperSpaces, Members, RoleRules } from "./ports";

export type TakeSpaceSecretPorts = {
	spaces: KeeperSpaces;
	members: Pick<Members, "roleIn">;
	rules: RoleRules;
	spaceStore: Pick<SpaceSecretStore, "values">;
	calls: Pick<HostCalls, "ask">;
	ownerId: string;
	deadlineMs: number;
};

export type TakeSpaceSecret = {
	spaceId: string;
	name: string;
	personId: string;
};

export const takeSpaceSecret =
	(ports: TakeSpaceSecretPorts) =>
	async (request: TakeSpaceSecret): Promise<string | null> => {
		const { spaceId, personId } = request;
		return atKeeper(
			await ports.spaces.hostOf(spaceId),
			{ personId, ownerId: ports.ownerId },
			async () => {
				await spaceAccess(
					ports.spaces.hostOf,
					spaceId,
					{ roleIn: (id) => ports.members.roleIn(personId, id), saves: true },
					ports.rules,
				);
				return (
					(await ports.spaceStore.values(spaceId, [request.name]))[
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
							client.spaceSecrets.take({ spaceId, name: request.name }),
						{ deadlineMs: ports.deadlineMs },
					),
				),
		);
	};
