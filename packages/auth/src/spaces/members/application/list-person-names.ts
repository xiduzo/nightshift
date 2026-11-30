import type { PersonStore } from "./ports";

export type ListPersonNamesPorts = {
	personStore: Pick<PersonStore, "names">;
};

export type ListPersonNames = { ids: readonly string[] };

export const listPersonNames =
	(ports: ListPersonNamesPorts) =>
	async (request: ListPersonNames): Promise<Map<string, string>> => {
		if (request.ids.length === 0) return new Map();
		return ports.personStore.names(request.ids);
	};
