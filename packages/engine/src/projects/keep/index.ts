export type {
	NewIds,
	ProjectDirectory,
	ProjectLog,
	ProjectStore,
	Repos,
	SpaceHolds,
	SpaceProjects,
	ThisDevice,
} from "./application/ports";
export {
	type CloneRecord,
	HOSTED_ELSEWHERE,
	type ListedProject,
	type MovingProject,
	NO_FOLDER,
	ownSpace,
	PROJECT_NOT_FOUND,
	type Project,
	type ProjectRecord,
	type ProjectRow,
	type TakenProjects,
} from "./domain/project";
export { normaliseRemote } from "./domain/remote";
export {
	asProjects,
	cloneHere,
	createProject,
	defineProject,
	recordCloneHere,
	restoreProject,
} from "./domain/steps";
export { type Keep, wireKeep } from "./wire";
