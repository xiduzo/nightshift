import type { ProjectRow, ProjectStore } from "../../keep";

export type ListProjectsHerePorts = {
	store: Pick<ProjectStore, "here">;
};

export type ListProjectsHere = { spaceId?: string };

export const listProjectsHere =
	(ports: ListProjectsHerePorts) =>
	async (request: ListProjectsHere): Promise<ProjectRow[]> =>
		ports.store.here(
			request.spaceId === undefined
				? { kept: true }
				: { kept: true, spaceId: request.spaceId },
		);
