import {
	createProject,
	HOSTED_ELSEWHERE,
	type NewIds,
	type ProjectLog,
	type ProjectStore,
	type SpaceHolds,
	type SpaceProjects,
} from "../../keep";

export type DefineProjectWithoutFolderPorts = {
	store: Pick<ProjectStore, "row">;
	spaceProjects: Pick<SpaceProjects, "create">;
	projectLog: Pick<ProjectLog, "append">;
	spaceHolds: SpaceHolds;
	ids: NewIds;
};

export type DefineProjectWithoutFolder = { spaceId: string; name: string };

export const defineProjectWithoutFolder =
	(ports: DefineProjectWithoutFolderPorts) =>
	async (
		request: DefineProjectWithoutFolder,
	): Promise<{ projectId: string }> => {
		const { spaceId, name } = request;
		const projectId = ports.ids.projectId();
		await ports.spaceHolds.unlessHeld(spaceId, () =>
			createProject(
				{ create: ports.spaceProjects.create, row: ports.store.row },
				{
					spaceId,
					projectId,
					entry: { name, remote: null, folder: false },
					onHost: HOSTED_ELSEWHERE,
				},
			),
		);
		await ports.projectLog.append({
			type: "ProjectAdded",
			payload: { projectId, name, remote: null, folder: false },
		});
		return { projectId };
	};
