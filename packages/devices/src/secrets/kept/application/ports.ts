import type { PersonalSecretName } from "../../../contract";
import type { KeptProjectSecret, Sealed } from "../domain/kept-secret";

export type SecretsCipher = {
	seal(value: string, bound: string): Promise<Sealed>;
	open(sealed: Sealed, bound: string): Promise<string>;
};

export type PersonalSecretStore = {
	list(ownerId: string): Promise<PersonalSecretName[]>;
	values(
		ownerId: string,
		names: readonly string[],
	): Promise<Record<string, string>>;
	set(
		ownerId: string,
		name: string,
		value: string,
		setBy: string | null,
	): Promise<void>;
	remove(ownerId: string, name: string): Promise<void>;
};

export type ProjectSecretStore = {
	list(projectId: string): Promise<KeptProjectSecret[]>;
	values(
		projectId: string,
		names?: readonly string[],
	): Promise<Record<string, string>>;
	set(
		project: { spaceId: string; projectId: string },
		name: string,
		value: string,
		setBy: string,
	): Promise<void>;
	remove(projectId: string, name: string): Promise<void>;
};

export type SpaceSecretStore = {
	list(spaceId: string): Promise<KeptProjectSecret[]>;
	values(
		spaceId: string,
		names?: readonly string[],
	): Promise<Record<string, string>>;
	set(
		spaceId: string,
		name: string,
		value: string,
		setBy: string,
	): Promise<void>;
	remove(spaceId: string, name: string): Promise<void>;
};
