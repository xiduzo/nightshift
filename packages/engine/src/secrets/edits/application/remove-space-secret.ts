import type { Permissions } from "@nightshift/auth";
import type { Access } from "../../../access";
import type { PersonActor } from "../../../contract";
import { type ProjectSecrets, type Reach, reachProjects } from "../../scopes";

const SAVES_FLOWS: Permissions = { flow: ["save"] };

export type RemoveSpaceSecretPorts = {
	access: Pick<Access, "openSpace">;
	projects: Reach<Pick<ProjectSecrets, "space">>;
};

export type RemoveSpaceSecret = {
	spaceId: string;
	name: string;
};

export const removeSpaceSecret =
	(ports: RemoveSpaceSecretPorts) =>
	async (
		actor: PersonActor,
		{ spaceId, name }: RemoveSpaceSecret,
	): Promise<void> => {
		await ports.access.openSpace(actor, {
			spaceId,
			need: SAVES_FLOWS,
		});
		await reachProjects(ports.projects).space.remove(
			spaceId,
			name,
			actor.personId,
		);
	};
