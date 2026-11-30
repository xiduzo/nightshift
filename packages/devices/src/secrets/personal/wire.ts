import type { PersonalSecrets } from "@nightshift/engine";
import type { Caller, PersonalSecretName } from "../../contract";
import type { HostCalls } from "../calls";
import type { PersonalSecretStore } from "../kept";
import { listHomeSecrets } from "./application/list-home-secrets";
import { listPersonalSecrets } from "./application/list-personal-secrets";
import { readHomeSecretValues } from "./application/read-home-secret-values";
import { readPersonalSecretValues } from "./application/read-personal-secret-values";
import { removeHomeSecret } from "./application/remove-home-secret";
import { removePersonalSecret } from "./application/remove-personal-secret";
import { saveHomeSecret } from "./application/save-home-secret";
import { savePersonalSecret } from "./application/save-personal-secret";
import { PERSONAL_DEADLINE_MS } from "./domain/personal-secrets";

export type PersonalDeps = {
	store: PersonalSecretStore;
	calls: HostCalls;
	ownerId: string;
	selfId: string;
	deadlineMs?: number;
};

export type PersonalSecretsHost = {
	list(caller: Caller): Promise<PersonalSecretName[]>;
	values(
		caller: Caller,
		input: { names: readonly string[] },
	): Promise<Record<string, string>>;
	set(caller: Caller, input: { name: string; value: string }): Promise<void>;
	remove(caller: Caller, input: { name: string }): Promise<void>;
};

export type Personal = { host: PersonalSecretsHost; device: PersonalSecrets };

export function wirePersonal(deps: PersonalDeps): Personal {
	const { store } = deps;
	const ports = {
		store,
		calls: deps.calls,
		ownerId: deps.ownerId,
		selfId: deps.selfId,
		deadlineMs: deps.deadlineMs ?? PERSONAL_DEADLINE_MS,
	};
	const list = listPersonalSecrets(ports);
	const values = readPersonalSecretValues(ports);
	const set = savePersonalSecret(ports);
	const remove = removePersonalSecret(ports);
	return {
		host: {
			list: listHomeSecrets({ store }),
			values: readHomeSecretValues({ store }),
			set: saveHomeSecret({ store }),
			remove: removeHomeSecret({ store }),
		},
		device: {
			list: () => list(),
			values: (names) => values({ names }),
			set: (name, value) => set({ name, value }),
			remove: (name) => remove({ name }),
		},
	};
}
