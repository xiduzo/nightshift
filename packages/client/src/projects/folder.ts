import type { Project } from "./types";

export function hasFolder(project: Pick<Project, "folder">): boolean {
	return project.folder;
}
