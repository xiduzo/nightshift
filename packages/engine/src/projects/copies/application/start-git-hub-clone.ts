import type { ComputerAccess } from "../../../access";
import type { Actor } from "../../../contract";
import type { GitHubClone } from "../domain/clones";
import type { GitHubClones } from "./ports";

export type StartGitHubClonePorts = {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	gitHub: Pick<GitHubClones, "start">;
};

export type StartGitHubClone = { repo: string };

export const startGitHubClone =
	(ports: StartGitHubClonePorts) =>
	async (actor: Actor, request: StartGitHubClone): Promise<GitHubClone> => {
		ports.computerAccess.openComputer(actor);
		return ports.gitHub.start(request.repo);
	};
