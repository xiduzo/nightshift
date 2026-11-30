import { findProgram } from "@nightshift/agents/types";
import type { ComputerAccess } from "../../access";
import type { Actor } from "../../contract";
import {
	type Git,
	type GitInstall,
	systemGit,
	systemGitInstaller,
} from "../../git";
import { nodeProjectFolders } from "./adapters/out/node-project-folders";
import { checkProjectFolder } from "./application/check-project-folder";
import { installGit } from "./application/install-git";
import type { GitInstaller, Programs } from "./application/ports";
import { setUpGit } from "./application/set-up-git";
import type { ProjectReadiness } from "./domain/readiness";

export type SetupDeps = {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	git?: Git;
	programs?: Programs;
	installer?: GitInstaller;
};

export type Setup = {
	check(path: string): Promise<ProjectReadiness>;
	setUpGit(input: {
		path: string;
		name?: string;
		email?: string;
	}): Promise<ProjectReadiness>;
	installGit(actor: Actor): Promise<GitInstall>;
};

export function wireSetup(deps: SetupDeps): Setup {
	const folders = nodeProjectFolders(deps.git ?? systemGit());
	const programs = deps.programs ?? {
		which: (name: string) => findProgram(name),
		platform: process.platform,
	};
	const check = checkProjectFolder({ folders, programs });
	const setUp = setUpGit({ folders, check });
	const install = installGit({
		computerAccess: deps.computerAccess,
		installer: deps.installer ?? systemGitInstaller(),
	});
	return {
		check: (path) => check({ path }),
		setUpGit: (input) => setUp(input),
		installGit: (actor) => install(actor),
	};
}
