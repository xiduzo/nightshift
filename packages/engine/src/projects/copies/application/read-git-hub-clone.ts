import type { ComputerAccess } from "../../../access";
import type { Actor } from "../../../contract";
import type { GitHubClone } from "../domain/clones";
import type { GitHubClones } from "./ports";

export type ReadGitHubClonePorts = {
	computerAccess: Pick<ComputerAccess, "openComputer">;
	gitHub: Pick<GitHubClones, "status">;
};

export type ReadGitHubClone = { repo: string };

export const readGitHubClone =
	(ports: ReadGitHubClonePorts) =>
	(actor: Actor, request: ReadGitHubClone): GitHubClone | null => {
		ports.computerAccess.openComputer(actor);
		return ports.gitHub.status(request.repo);
	};
