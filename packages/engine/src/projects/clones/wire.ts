import type {
	CloneRecord,
	Keep,
	ListedProject,
	MovingProject,
	NewIds,
	ProjectDirectory,
	ProjectLog,
	ProjectRow,
	Repos,
	SpaceHolds,
	TakenProjects,
} from "../keep";
import { addProjectFromRemote } from "./application/add-project-from-remote";
import { checkProjectMove } from "./application/check-project-move";
import { defineProjectWithoutFolder } from "./application/define-project-without-folder";
import { findProject } from "./application/find-project";
import { findProjectSpace } from "./application/find-project-space";
import { listClonedHere } from "./application/list-cloned-here";
import { listClones } from "./application/list-clones";
import { listProjectsHere } from "./application/list-projects-here";
import type { KnownSpaces } from "./application/ports";
import { readRemotes } from "./application/read-remotes";
import { recordClone } from "./application/record-clone";
import { setClones } from "./application/set-clones";

export type ClonesDeps = Keep & {
	projectLog: ProjectLog;
	repos: Repos;
	directory: ProjectDirectory;
	spaceHolds: SpaceHolds;
	ids: NewIds;
	knownSpaces: KnownSpaces;
};

export type Projects = {
	list(spaceId?: string): Promise<ProjectRow[]>;
	listInSpace(spaceId?: string): Promise<ListedProject[]>;
	find(projectId: string, spaceId?: string): Promise<ListedProject>;
	ofSpace(
		spaceId: string,
	): Promise<(MovingProject & { clone: boolean; walked: boolean })[]>;
	matching(input: {
		ids?: readonly string[];
		remotes?: readonly string[];
	}): Promise<MovingProject[]>;
	clones(
		spaceId: string,
		projectId: string,
	): Promise<{ deviceId: string; deviceName: string | null }[]>;
	clonePath(projectId: string, spaceId: string): Promise<string | null>;
	recordClone(spaceId: string, record: CloneRecord): Promise<void>;
	setClones(
		spaceId: string,
		input: {
			deviceId: string;
			deviceName: string;
			projectIds: readonly string[];
		},
	): Promise<{ added: string[]; removed: string[] }>;
	clonedHere(spaceId: string): Promise<string[]>;
	forgetDevice(deviceId: string): Promise<void>;
	addFromRemote(
		spaceId: string,
		input: { name: string; remote: string },
	): Promise<{ projectId: string }>;
	defineWithoutFolder(
		spaceId: string,
		input: { name: string },
	): Promise<{ projectId: string }>;
	take(spaceId: string, taken: TakenProjects): Promise<void>;
	refuseMove(projectId: string, from: string, to: string): Promise<void>;
	spaceOf(projectId: string): Promise<string | null>;
	readRemotes(): Promise<void>;
};

export function wireClones(deps: ClonesDeps): Projects {
	const find = findProject(deps);
	const listHere = listProjectsHere(deps);
	return {
		list: (spaceId) => listHere(spaceId === undefined ? {} : { spaceId }),
		listInSpace: (spaceId) => deps.store.listInSpace(spaceId),
		find: (projectId, spaceId) =>
			find(spaceId === undefined ? { projectId } : { projectId, spaceId }),
		ofSpace: (spaceId) => deps.store.ofSpace(spaceId),
		matching: (input) => deps.store.matching(input),
		clones: (spaceId, projectId) => listClones(deps)({ spaceId, projectId }),
		clonePath: (projectId, spaceId) => deps.store.clonePath(projectId, spaceId),
		recordClone: (spaceId, clone) => recordClone(deps)({ spaceId, clone }),
		setClones: (spaceId, input) => setClones(deps)({ spaceId, ...input }),
		clonedHere: (spaceId) => listClonedHere(deps)({ spaceId }),
		forgetDevice: (deviceId) => deps.spaceProjects.forgetDevice(deviceId),
		addFromRemote: (spaceId, input) =>
			addProjectFromRemote(deps)({ spaceId, ...input }),
		defineWithoutFolder: (spaceId, input) =>
			defineProjectWithoutFolder(deps)({ spaceId, ...input }),
		take: (spaceId, taken) => deps.spaceProjects.take(spaceId, taken),
		refuseMove: (projectId, from, to) =>
			checkProjectMove(deps)({ projectId, from, to }),
		spaceOf: (projectId) => findProjectSpace(deps)({ projectId }),
		readRemotes: () => readRemotes(deps)(),
	};
}
