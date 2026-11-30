export type Sealed = { ciphertext: string; iv: string };

export type KeptProjectSecret = {
	name: string;
	setAt: number;
	setBy: string | null;
};

export const SECRETS_KEY_MIN = 32;

export const personalBound = (ownerId: string, name: string): string =>
	`${ownerId}\n${name}`;

export const projectBound = (projectId: string, name: string): string =>
	`project:${projectId}\n${name}`;

export const spaceBound = (spaceId: string, name: string): string =>
	`space:${spaceId}\n${name}`;
