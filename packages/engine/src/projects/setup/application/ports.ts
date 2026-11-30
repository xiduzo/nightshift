import type { GitInstall } from "../../../git";

export type ProjectFolders = {
	gitInstalled(): Promise<boolean>;
	isDirectory(path: string): Promise<boolean>;
	realpath(path: string): Promise<string>;
	topLevel(dir: string): Promise<string | null>;
	hasCommit(dir: string): Promise<boolean>;
	hasIdentity(dir: string): Promise<boolean>;
	init(dir: string): Promise<void>;
	setIdentity(
		dir: string,
		key: "user.name" | "user.email",
		value: string,
	): Promise<void>;
	hasGitignore(dir: string): Promise<boolean>;
	writeGitignore(dir: string, text: string): Promise<void>;
	commitAll(dir: string, message: string): Promise<void>;
};

/** @filledBy engine/wire */
export type Programs = {
	which(name: string): string | null;
	platform: string;
};

/** @filledBy engine/git */
export type GitInstaller = {
	install(): Promise<GitInstall>;
};
