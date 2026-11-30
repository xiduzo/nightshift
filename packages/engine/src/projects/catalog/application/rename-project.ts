import type { Permissions } from "@nightshift/auth";
import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../access";
import type { Actor } from "../../../contract";
import {
	asProjects,
	defineProject,
	PROJECT_NOT_FOUND,
	type Project,
	type ProjectLog,
	type ProjectStore,
	type SpaceProjects,
	type ThisDevice,
} from "../../keep";

const ADD_PROJECTS: Permissions = { project: ["add"] };

export type RenameProjectPorts = {
	access: Pick<Access, "openSpace">;
	store: Pick<ProjectStore, "find" | "row">;
	spaceProjects: Pick<SpaceProjects, "define" | "clones">;
	projectLog: Pick<ProjectLog, "append">;
	thisDevice: ThisDevice;
};

export type RenameProject = {
	spaceId: string;
	projectId: string;
	name: string;
};

export const renameProject =
	(ports: RenameProjectPorts) =>
	async (actor: Actor, request: RenameProject): Promise<Project> => {
		await ports.access.openSpace(actor, {
			spaceId: request.spaceId,
			need: ADD_PROJECTS,
		});
		const { spaceId, projectId, name } = request;
		const { store } = ports;
		const notFound = () => new Refusal("not-found", PROJECT_NOT_FOUND);
		if (!(await store.find(projectId, spaceId))) throw notFound();
		const row = await store.row(projectId);
		if (!row) throw notFound();
		if (row.name !== name) {
			await defineProject(
				(r, change) => ports.spaceProjects.define(r, change),
				row,
				{ name },
			);
			await ports.projectLog.append({
				type: "ProjectRenamed",
				payload: { projectId, name },
			});
		}
		const renamed = await store.find(projectId, spaceId);
		if (!renamed) throw notFound();
		const [project] = await asProjects(
			{
				clones: (id, ids) => ports.spaceProjects.clones(id, ids),
				deviceId: () => ports.thisDevice.deviceId(),
			},
			spaceId,
			[renamed],
		);
		if (!project) throw notFound();
		return project;
	};
