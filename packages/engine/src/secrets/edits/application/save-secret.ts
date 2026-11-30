import type { ComputerAccess } from "../../../access";
import type { Actor } from "../../../contract";
import {
	type ComputerSecrets,
	checkSecret,
	type KnownSecrets,
	type PersonalSecrets,
	type Reach,
	type SecretFacts,
	type SecretScope,
	saveIn,
} from "../../scopes";

export type ScopePorts = {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	computer: ComputerSecrets;
	facts: Pick<SecretFacts, "saved" | "writeSaved">;
	personal: Reach<Pick<PersonalSecrets, "values" | "set" | "remove">>;
	known: KnownSecrets;
	now: () => number;
};

export type SaveSecret = { name: string; value: string; scope?: SecretScope };

export const saveSecret =
	(ports: ScopePorts) =>
	async (
		actor: Actor,
		{ name, value, scope = "computer" }: SaveSecret,
	): Promise<void> => {
		ports.computerAccess.openComputer(actor);
		checkSecret(name, value);
		await saveIn(ports, scope, name, value);
	};
