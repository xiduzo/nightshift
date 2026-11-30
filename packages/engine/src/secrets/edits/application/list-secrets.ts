import type { ComputerAccess } from "../../../access";
import type { Actor } from "../../../contract";
import {
	type KnownSecrets,
	listPersonalNames,
	type PersonalSecrets,
	type Reach,
	type SecretEnvironment,
	type SecretFacts,
	type SecretList,
	type SecretReferences,
	secretRows,
} from "../../scopes";

export type ListSecretsPorts = {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	facts: Pick<SecretFacts, "saved" | "usedAt">;
	references: SecretReferences;
	personal: Reach<Pick<PersonalSecrets, "list">>;
	known: KnownSecrets;
	env: SecretEnvironment;
};

export type ListSecrets = { named?: Iterable<string> };

export const listSecrets =
	(ports: ListSecretsPorts) =>
	async (actor: Actor, { named = [] }: ListSecrets): Promise<SecretList> => {
		ports.computerAccess.openComputer(actor);
		const personal = await listPersonalNames(ports);
		return secretRows({
			personal,
			usedBy: ports.references.usedBy(),
			saved: ports.facts.saved(),
			used: ports.facts.usedAt(),
			env: ports.env,
			named,
		});
	};
