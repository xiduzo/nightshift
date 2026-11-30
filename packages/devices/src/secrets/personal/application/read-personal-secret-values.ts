import type { HostCalls } from "../../calls";
import type { PersonalSecretStore } from "../../kept";

export type ReadPersonalSecretValuesPorts = {
	store: Pick<PersonalSecretStore, "values">;
	calls: Pick<HostCalls, "home" | "ask">;
	ownerId: string;
	deadlineMs: number;
};

export type ReadPersonalSecretValues = { names: readonly string[] };

export const readPersonalSecretValues =
	(ports: ReadPersonalSecretValuesPorts) =>
	async (
		request: ReadPersonalSecretValues,
	): Promise<Record<string, string>> => {
		const { names } = request;
		if (names.length === 0) return {};
		const home = await ports.calls.home();
		if (!home) return ports.store.values(ports.ownerId, names);
		return ports.calls.ask(
			home.hostId,
			(client) => client.secrets.values({ names: [...names] }),
			{ deadlineMs: ports.deadlineMs },
		);
	};
