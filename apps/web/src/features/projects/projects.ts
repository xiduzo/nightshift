import { hasFolder } from "@nightshift/client";
import { useQuery } from "@tanstack/react-query";
import type { Project } from "@/shared/api";
import { projectQueries } from "./queries";

export const NOT_ON_THIS_COMPUTER = "Not on this computer";

export function projectFolder(project: Pick<Project, "repoPath">): string {
	return project.repoPath ?? NOT_ON_THIS_COMPUTER;
}

export function notHere(project: Pick<Project, "repoPath" | "folder">) {
	return project.repoPath === null && hasFolder(project);
}

export function useHasFolder(projectId: string): boolean {
	const project = useQuery(projectQueries.list()).data?.find(
		(p) => p.id === projectId,
	);
	return project ? hasFolder(project) : true;
}
