import type { Caller } from "../../../contract";
import type { PersonalSecretStore } from "../../kept";
import { ownerOf } from "../domain/personal-secrets";

export type ReadHomeSecretValuesPorts = {
	store: Pick<PersonalSecretStore, "values">;
};

export type ReadHomeSecretValues = { names: readonly string[] };

export const readHomeSecretValues =
	(ports: ReadHomeSecretValuesPorts) =>
	async (
		caller: Caller,
		request: ReadHomeSecretValues,
	): Promise<Record<string, string>> =>
		ports.store.values(ownerOf(caller), request.names);
