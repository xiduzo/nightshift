import type { GitHubAccess, GitHubRepo } from "../../../github";
import type { GitHubClone } from "../domain/clones";
import type { CopySpace } from "../domain/copies";

export type GitHubClones = {
	access(): Promise<GitHubAccess>;
	repos(): Promise<GitHubRepo[]>;
	start(input: string): Promise<GitHubClone>;
	status(input: string): GitHubClone | null;
	copy(input: string): Promise<GitHubClone>;
};

export type CloneOrigins = {
	match(path: string, remote: string): Promise<boolean>;
};

/** @filledBy daemon */
export type CopySpaces = {
	spaceIds(): Promise<string[]>;
	space(spaceId: string): CopySpace;
	enabled(): boolean;
};

/** @filledBy engine/wire */
export type CopyGround = {
	now(): number;
	isGitHub(remote: string): boolean;
	added(): void;
};
