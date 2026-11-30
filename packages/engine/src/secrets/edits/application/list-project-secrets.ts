import type { Access } from "../../../access";
import type { PersonActor, ProjectRef } from "../../../contract";
import {
	type KnownSecrets,
	type ProjectSecretName,
	type ProjectSecrets,
	type Reach,
	reachProjects,
} from "../../scopes";

export type ListProjectSecretsPorts = {
	access: Pick<Access, "openSpace">;
	projects: Reach<Pick<ProjectSecrets, "list">>;
	known: Pick<KnownSecrets, "projectNamesOf">;
};

export type ListProjectSecrets = { project: ProjectRef };

export const listProjectSecrets =
	(ports: ListProjectSecretsPorts) =>
	async (
		actor: PersonActor,
		{ project }: ListProjectSecrets,
	): Promise<ProjectSecretName[]> => {
		await ports.access.openSpace(actor, { spaceId: project.spaceId });
		const listed = await reachProjects(ports.projects).list(
			project,
			actor.personId,
		);
		const known = ports.known.projectNamesOf(project.projectId);
		known.clear();
		for (const { name } of listed) known.add(name);
		return listed;
	};
