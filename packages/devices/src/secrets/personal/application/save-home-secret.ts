import type { Caller } from "../../../contract";
import type { PersonalSecretStore } from "../../kept";
import { ownerOf } from "../domain/personal-secrets";

export type SaveHomeSecretPorts = {
	store: Pick<PersonalSecretStore, "set">;
};

export type SaveHomeSecret = { name: string; value: string };

export const saveHomeSecret =
	(ports: SaveHomeSecretPorts) =>
	async (caller: Caller, request: SaveHomeSecret): Promise<void> =>
		ports.store.set(
			ownerOf(caller),
			request.name,
			request.value,
			caller.deviceId,
		);
