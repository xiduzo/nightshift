import type { ProjectStore } from "../../keep";

export type FindProjectSpacePorts = {
	store: Pick<ProjectStore, "row">;
};

export type FindProjectSpace = { projectId: string };

export const findProjectSpace =
	(ports: FindProjectSpacePorts) =>
	async (request: FindProjectSpace): Promise<string | null> => {
		const row = await ports.store.row(request.projectId);
		return row?.spaceId ?? null;
	};
