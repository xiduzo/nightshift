import type { Permissions } from "@nightshift/auth";
import { secretNameSchema } from "@nightshift/flows";
import type { Access } from "../../../access";
import type { PersonActor, ProjectRef } from "../../../contract";
import {
	movedValue,
	type ProjectSecrets,
	type Reach,
	reachProjects,
	type SecretScope,
	saveIn,
} from "../../scopes";
import type { ScopePorts } from "./save-secret";

const SAVES_FLOWS: Permissions = { flow: ["save"] };

export type MoveSecretFromProjectPorts = ScopePorts & {
	access: Pick<Access, "openSpace">;
	projects: Reach<Pick<ProjectSecrets, "take" | "remove">>;
};

export type MoveSecretFromProject = {
	project: ProjectRef;
	name: string;
	to: SecretScope;
};

export const moveSecretFromProject =
	(ports: MoveSecretFromProjectPorts) =>
	async (
		actor: PersonActor,
		{ project, name, to }: MoveSecretFromProject,
	): Promise<void> => {
		ports.computerAccess.openComputer(actor);
		await ports.access.openSpace(actor, {
			spaceId: project.spaceId,
			need: SAVES_FLOWS,
		});
		secretNameSchema.parse(name);
		const value = movedValue(
			await reachProjects(ports.projects).take(project, name, actor.personId),
			"project",
			name,
		);
		await saveIn(ports, to, name, value);
		await reachProjects(ports.projects).remove(project, name, actor.personId);
		ports.known.projectNamesOf(project.projectId).delete(name);
	};
