import type { Caller, PersonalSecretName } from "../../../contract";
import type { PersonalSecretStore } from "../../kept";
import { ownerOf } from "../domain/personal-secrets";

export type ListHomeSecretsPorts = {
	store: Pick<PersonalSecretStore, "list">;
};

export const listHomeSecrets =
	(ports: ListHomeSecretsPorts) =>
	async (caller: Caller): Promise<PersonalSecretName[]> =>
		ports.store.list(ownerOf(caller));
