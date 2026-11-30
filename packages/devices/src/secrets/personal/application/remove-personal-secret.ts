import type { HostCalls } from "../../calls";
import type { PersonalSecretStore } from "../../kept";

export type RemovePersonalSecretPorts = {
	store: Pick<PersonalSecretStore, "remove">;
	calls: Pick<HostCalls, "home" | "ask">;
	ownerId: string;
	deadlineMs: number;
};

export type RemovePersonalSecret = { name: string };

export const removePersonalSecret =
	(ports: RemovePersonalSecretPorts) =>
	async (request: RemovePersonalSecret): Promise<void> => {
		const { name } = request;
		const home = await ports.calls.home();
		if (!home) return ports.store.remove(ports.ownerId, name);
		return ports.calls.ask(
			home.hostId,
			(client) => client.secrets.remove({ name }),
			{ deadlineMs: ports.deadlineMs },
		);
	};
