import type { Access } from "../../../access";
import type { PersonActor } from "../../../contract";
import {
	type ProjectSecretName,
	type ProjectSecrets,
	type Reach,
	reachProjects,
} from "../../scopes";

export type ListSpaceSecretsPorts = {
	access: Pick<Access, "openSpace">;
	projects: Reach<Pick<ProjectSecrets, "space">>;
};

export type ListSpaceSecrets = { spaceId: string };

export const listSpaceSecrets =
	(ports: ListSpaceSecretsPorts) =>
	async (
		actor: PersonActor,
		{ spaceId }: ListSpaceSecrets,
	): Promise<ProjectSecretName[]> => {
		await ports.access.openSpace(actor, { spaceId });
		return reachProjects(ports.projects).space.list(spaceId, actor.personId);
	};
