import type { HostCalls } from "../../calls";
import type { PersonalSecretStore } from "../../kept";

export type SavePersonalSecretPorts = {
	store: Pick<PersonalSecretStore, "set">;
	calls: Pick<HostCalls, "home" | "ask">;
	ownerId: string;
	selfId: string;
	deadlineMs: number;
};

export type SavePersonalSecret = { name: string; value: string };

export const savePersonalSecret =
	(ports: SavePersonalSecretPorts) =>
	async (request: SavePersonalSecret): Promise<void> => {
		const { name, value } = request;
		const home = await ports.calls.home();
		if (!home) {
			return ports.store.set(ports.ownerId, name, value, ports.selfId);
		}
		return ports.calls.ask(
			home.hostId,
			(client) => client.secrets.set({ name, value }),
			{ deadlineMs: ports.deadlineMs },
		);
	};
