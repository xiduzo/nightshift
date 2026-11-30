import type { SpaceProjects } from "../../keep";

export type ListClonesPorts = {
	spaceProjects: Pick<SpaceProjects, "clones">;
};

export type ListClones = { spaceId: string; projectId: string };

export const listClones =
	(ports: ListClonesPorts) =>
	async (
		request: ListClones,
	): Promise<{ deviceId: string; deviceName: string | null }[]> => {
		const clones = await ports.spaceProjects.clones(request.spaceId, [
			request.projectId,
		]);
		return clones.get(request.projectId) ?? [];
	};
