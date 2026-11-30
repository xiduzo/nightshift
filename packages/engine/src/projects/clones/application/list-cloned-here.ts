import type { ProjectStore } from "../../keep";

export type ListClonedHerePorts = {
	store: Pick<ProjectStore, "here">;
};

export type ListClonedHere = { spaceId: string };

export const listClonedHere =
	(ports: ListClonedHerePorts) =>
	async (request: ListClonedHere): Promise<string[]> => {
		const rows = await ports.store.here({ spaceId: request.spaceId });
		return rows.map((row) => row.id);
	};
