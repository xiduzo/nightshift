import type { PersonalSecretName } from "../../../contract";
import type { HostCalls } from "../../calls";
import type { PersonalSecretStore } from "../../kept";

export type ListPersonalSecretsPorts = {
	store: Pick<PersonalSecretStore, "list">;
	calls: Pick<HostCalls, "home" | "ask">;
	ownerId: string;
	deadlineMs: number;
};

export const listPersonalSecrets =
	(ports: ListPersonalSecretsPorts) =>
	async (): Promise<PersonalSecretName[]> => {
		const home = await ports.calls.home();
		if (!home) return ports.store.list(ports.ownerId);
		return ports.calls.ask(home.hostId, (client) => client.secrets.list(), {
			deadlineMs: ports.deadlineMs,
		});
	};
