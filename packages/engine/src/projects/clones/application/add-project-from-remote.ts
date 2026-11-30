import {
	createProject,
	HOSTED_ELSEWHERE,
	type NewIds,
	ownSpace,
	type ProjectLog,
	type ProjectStore,
	restoreProject,
	type SpaceHolds,
	type SpaceProjects,
} from "../../keep";

export type AddProjectFromRemotePorts = {
	store: Pick<ProjectStore, "byRemote" | "row">;
	spaceProjects: Pick<SpaceProjects, "define" | "create">;
	projectLog: Pick<ProjectLog, "append">;
	spaceHolds: SpaceHolds;
	ids: NewIds;
};

export type AddProjectFromRemote = {
	spaceId: string;
	name: string;
	remote: string;
};

export const addProjectFromRemote =
	(ports: AddProjectFromRemotePorts) =>
	async (request: AddProjectFromRemote): Promise<{ projectId: string }> => {
		const { spaceId, name, remote } = request;
		const found = await ports.store.byRemote(remote);
		if (found) {
			await restoreProject(ownSpace(found, spaceId), {
				define: (row, change) => ports.spaceProjects.define(row, change),
				append: (fact) => ports.projectLog.append(fact),
			});
			return { projectId: found.id };
		}
		const projectId = ports.ids.projectId();
		await ports.spaceHolds.unlessHeld(spaceId, () =>
			createProject(
				{ create: ports.spaceProjects.create, row: ports.store.row },
				{
					spaceId,
					projectId,
					entry: { name, remote, folder: true },
					onHost: HOSTED_ELSEWHERE,
				},
			),
		);
		await ports.projectLog.append({
			type: "ProjectAdded",
			payload: { projectId, name, remote },
		});
		return { projectId };
	};
