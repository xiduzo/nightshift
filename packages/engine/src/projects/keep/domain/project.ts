import { Refusal } from "@nightshift/refusal";
import { instant } from "@nightshift/time";

export const HOSTED_ELSEWHERE =
	"Your Host keeps the projects of this Space. Change them on your Host.";

export const PROJECT_NOT_FOUND = "Night Shift cannot find this project.";

export const NO_FOLDER =
	"This project has no folder, and it cannot get one. Add the folder as a new project instead.";

export const IN_ANOTHER_SPACE =
	"This folder is a project in another Space. Switch to that Space to use it.";

export type ProjectRecord = {
	id: string;
	spaceId: string;
	name: string;
	remote: string | null;
	folder: boolean;
	createdAt: Date;
	removedAt: Date | null;
};

export type ProjectRow = ProjectRecord & { repoPath: string };

export type ListedProject = ProjectRecord & { repoPath: string | null };

export type MovingProject = {
	id: string;
	spaceId: string;
	name: string;
	remote: string | null;
	folder: boolean;
	createdAt: number;
	removedAt: number | null;
};

export type CloneRecord = {
	projectId: string;
	deviceId: string;
	deviceName: string;
};

export type TakenProjects = {
	define?: readonly Omit<MovingProject, "spaceId">[];
	restore?: readonly string[];
	clones?: readonly CloneRecord[];
};

export type DocumentClone = { deviceId: string; deviceName: string | null };

export type Project = {
	id: string;
	name: string;
	repoPath: string | null;
	remote: string | null;
	folder: boolean;
	createdAt: number;
	clones: ProjectClone[];
};

export type ProjectClone = {
	deviceId: string;
	deviceName: string | null;
	thisDevice: boolean;
};

export function toProject(
	row: ListedProject,
	clones: readonly DocumentClone[],
	deviceId: string,
): Project {
	const listed = clones.map((c) => ({
		deviceId: c.deviceId,
		deviceName: c.deviceName,
		thisDevice: c.deviceId === deviceId,
	}));
	if (row.repoPath !== null && !listed.some((c) => c.thisDevice)) {
		listed.unshift({ deviceId, deviceName: null, thisDevice: true });
	}
	return {
		id: row.id,
		name: row.name,
		repoPath: row.repoPath,
		remote: row.remote,
		folder: row.folder,
		createdAt: instant(row.createdAt),
		clones: listed,
	};
}

export function ownSpace<T extends { spaceId: string }>(
	row: T,
	spaceId: string,
): T {
	if (row.spaceId !== spaceId) {
		throw new Refusal("conflict", IN_ANOTHER_SPACE);
	}
	return row;
}

export type ProjectsHere = {
	path?: string;
	projectId?: string;
	spaceId?: string;
	kept?: true;
	withoutRemote?: true;
};

export type SpaceProjectRow = MovingProject & {
	clone: boolean;
	walked: boolean;
};

export type CloneHere = {
	spaceId: string;
	projectId: string;
	deviceId: string;
	path: string;
};

export type NewProjectEntry = {
	name: string;
	remote: string | null;
	folder: boolean;
};

export type ProjectEntryChange = {
	name?: string;
	remote?: string | null;
	removed?: boolean;
};
