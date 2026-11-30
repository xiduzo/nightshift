import type { ComputerAccess } from "../../../access";
import type { Actor } from "../../../contract";
import type { GitHubRepo } from "../../../github";
import type { GitHubClones } from "./ports";

export type ListGitHubReposPorts = {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	gitHub: Pick<GitHubClones, "repos">;
};

export const listGitHubRepos =
	(ports: ListGitHubReposPorts) =>
	async (actor: Actor): Promise<GitHubRepo[]> => {
		ports.computerAccess.openComputer(actor);
		return ports.gitHub.repos();
	};
