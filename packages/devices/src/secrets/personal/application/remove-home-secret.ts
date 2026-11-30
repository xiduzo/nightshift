import type { Caller } from "../../../contract";
import type { PersonalSecretStore } from "../../kept";
import { ownerOf } from "../domain/personal-secrets";

export type RemoveHomeSecretPorts = {
	store: Pick<PersonalSecretStore, "remove">;
};

export type RemoveHomeSecret = { name: string };

export const removeHomeSecret =
	(ports: RemoveHomeSecretPorts) =>
	async (caller: Caller, request: RemoveHomeSecret): Promise<void> =>
		ports.store.remove(ownerOf(caller), request.name);
