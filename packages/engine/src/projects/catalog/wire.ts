import type { Access } from "../../access";
import type {
	Keep,
	NewIds,
	ProjectDirectory,
	ProjectLog,
	Repos,
	SpaceHolds,
	ThisDevice,
} from "../keep";
import { addProject } from "./application/add-project";
import { addProjectWithoutFolder } from "./application/add-project-without-folder";
import { listBranches } from "./application/list-branches";
import { listProjects } from "./application/list-projects";
import type { HostRelay, ProjectRuns } from "./application/ports";
import { removeProject } from "./application/remove-project";
import { renameProject } from "./application/rename-project";
import { useProjectFolder } from "./application/use-project-folder";

export type CatalogDeps = Keep & {
	access: Pick<Access, "openSpace">;
	projectLog: ProjectLog;
	thisDevice: ThisDevice;
	repos: Repos;
	directory: ProjectDirectory;
	spaceHolds: SpaceHolds;
	relay?: HostRelay;
	ids: NewIds;
	runs: ProjectRuns;
};

export type Catalog = {
	listProjects: ReturnType<typeof listProjects>;
	addProject: ReturnType<typeof addProject>;
	addProjectWithoutFolder: ReturnType<typeof addProjectWithoutFolder>;
	useProjectFolder: ReturnType<typeof useProjectFolder>;
	renameProject: ReturnType<typeof renameProject>;
	removeProject: ReturnType<typeof removeProject>;
	listBranches: ReturnType<typeof listBranches>;
};

export function wireCatalog(deps: CatalogDeps): Catalog {
	return {
		listProjects: listProjects(deps),
		addProject: addProject(deps),
		addProjectWithoutFolder: addProjectWithoutFolder(deps),
		useProjectFolder: useProjectFolder(deps),
		renameProject: renameProject(deps),
		removeProject: removeProject(deps),
		listBranches: listBranches(deps),
	};
}
