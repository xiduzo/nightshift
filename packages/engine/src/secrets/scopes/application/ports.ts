import type { ProjectRef, StepRun } from "../../../contract";
import type { ProjectSecretName } from "../domain/secret-views";

/** @filledBy engine/key-store */
export type ComputerSecrets = {
	get(name: string): Promise<string | null>;
	set(name: string, value: string): Promise<void>;
	delete(name: string): Promise<void>;
};

export type SecretFacts = {
	saved(): ReadonlyMap<string, number | null>;
	usedAt(): ReadonlyMap<string, number>;
	writeSaved(
		saved: ReadonlyMap<string, number | null>,
		forget?: readonly string[],
	): Promise<void>;
	writeUsed(used: ReadonlyMap<string, number>): Promise<void>;
	onSavedChange(listener: () => void): () => void;
};

/** @filledBy engine/settings */
export type SecretReferences = {
	usedBy(): ReadonlyMap<string, readonly string[]>;
};

/** @filledBy devices */
export type PersonalSecrets = {
	list(): Promise<{ name: string; setAt: number }[]>;
	values(names: readonly string[]): Promise<Record<string, string>>;
	set(name: string, value: string): Promise<void>;
	remove(name: string): Promise<void>;
};

/** @filledBy devices */
export type ProjectSecrets = {
	list(project: ProjectRef, personId: string): Promise<ProjectSecretName[]>;
	values(
		run: StepRun,
		names?: readonly string[],
	): Promise<Record<string, string>>;
	set(
		project: ProjectRef,
		name: string,
		value: string,
		personId: string,
	): Promise<void>;
	remove(project: ProjectRef, name: string, personId: string): Promise<void>;
	take(
		project: ProjectRef,
		name: string,
		personId: string,
	): Promise<string | null>;
	kept(project: ProjectRef, names?: readonly string[]): Promise<string[]>;
	space: SpaceSecrets;
};

/** @filledBy devices */
export type SpaceSecrets = {
	list(spaceId: string, personId: string): Promise<ProjectSecretName[]>;
	set(
		spaceId: string,
		name: string,
		value: string,
		personId: string,
	): Promise<void>;
	remove(spaceId: string, name: string, personId: string): Promise<void>;
	take(spaceId: string, name: string, personId: string): Promise<string | null>;
};
