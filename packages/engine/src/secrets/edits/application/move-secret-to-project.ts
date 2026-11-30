import { secretNameSchema } from "@nightshift/flows";
import type { PersonActor, ProjectRef } from "../../../contract";
import {
	movedValue,
	type ProjectSecrets,
	type Reach,
	reachProjects,
	removeIn,
	type SecretScope,
	valueIn,
} from "../../scopes";
import type { ScopePorts } from "./save-secret";

export type MoveSecretToProjectPorts = ScopePorts & {
	projects: Reach<Pick<ProjectSecrets, "set">>;
};

export type MoveSecretToProject = {
	name: string;
	from: SecretScope;
	project: ProjectRef;
};

export const moveSecretToProject =
	(ports: MoveSecretToProjectPorts) =>
	async (
		actor: PersonActor,
		{ name, from, project }: MoveSecretToProject,
	): Promise<void> => {
		ports.computerAccess.openComputer(actor);
		secretNameSchema.parse(name);
		const value = movedValue(await valueIn(ports, from, name), from, name);
		await reachProjects(ports.projects).set(
			project,
			name,
			value,
			actor.personId,
		);
		ports.known.projectNamesOf(project.projectId).add(name);
		await removeIn(ports, from, name);
	};
