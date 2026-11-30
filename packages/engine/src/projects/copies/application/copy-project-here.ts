import { Refusal } from "@nightshift/refusal";
import { PROJECT_NOT_FOUND } from "../../keep";
import {
	beginCopy,
	type CopySpace,
	type CopyState,
	NOTHING_TO_COPY,
	type ProjectCopy,
} from "../domain/copies";
import type { CloneOrigins, CopyGround, GitHubClones } from "./ports";

export type CopyPorts = {
	gitHub: Pick<GitHubClones, "copy">;
	origins: CloneOrigins;
	ground: CopyGround;
	state: CopyState;
};

const stepsOf = (ports: CopyPorts) => ({
	isGitHub: (remote: string) => ports.ground.isGitHub(remote),
	clone: (remote: string) => ports.gitHub.copy(remote),
	matchOrigin: (path: string, remote: string) =>
		ports.origins.match(path, remote),
	added: () => ports.ground.added(),
	now: () => ports.ground.now(),
});

export type CopyProjectHere = { space: CopySpace; projectId: string };

export const copyProjectHere =
	(ports: CopyPorts) =>
	async (request: CopyProjectHere): Promise<ProjectCopy | null> => {
		const { space, projectId } = request;
		const project = (await space.listProjects()).find(
			(p) => p.id === projectId,
		);
		if (!project) throw new Refusal("not-found", PROJECT_NOT_FOUND);
		if (!project.folder) throw new Refusal("conflict", NOTHING_TO_COPY);
		if (project.repoPath !== null) return null;
		return beginCopy(stepsOf(ports), ports.state, space, project);
	};
