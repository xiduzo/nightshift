import type { RowBatch } from "../../../contract";
import type { Branches } from "../../../git";
import type { EnginePayloads } from "../../../log";
import type {
	CloneHere,
	CloneRecord,
	DocumentClone,
	ListedProject,
	MovingProject,
	NewProjectEntry,
	ProjectEntryChange,
	ProjectRecord,
	ProjectRow,
	ProjectsHere,
	SpaceProjectRow,
	TakenProjects,
} from "../domain/project";

export type ProjectStore = {
	row(projectId: string): Promise<ProjectRecord | null>;
	find(projectId: string, spaceId?: string): Promise<ListedProject | null>;
	listInSpace(spaceId?: string): Promise<ListedProject[]>;
	here(filter: ProjectsHere): Promise<ProjectRow[]>;
	byRemote(remote: string): Promise<ProjectRecord | null>;
	clonePath(projectId: string, spaceId?: string): Promise<string | null>;
	withoutFolder(projectId: string): Promise<boolean>;
	ofSpace(spaceId: string): Promise<SpaceProjectRow[]>;
	matching(input: {
		ids?: readonly string[];
		remotes?: readonly string[];
	}): Promise<MovingProject[]>;
	keepHosted(row: {
		id: string;
		spaceId: string;
		name: string;
		remote: string;
	}): Promise<void>;
	keepHostedWithoutFolder(row: {
		id: string;
		spaceId: string;
		name: string;
	}): Promise<void>;
	addClone(clone: CloneHere): Promise<void>;
	cloneRow(clone: CloneHere & { moved: boolean }): RowBatch;
	forgetClones(deviceId: string): RowBatch;
	adoptClones(from: string, to: string): RowBatch;
};

export type SpaceProjects = {
	define(row: ProjectRecord, change: ProjectEntryChange): Promise<boolean>;
	create(
		spaceId: string,
		projectId: string,
		entry: NewProjectEntry,
	): Promise<boolean>;
	recordCloneHere(spaceId: string, clone: CloneRecord): Promise<boolean>;
	recordClone(
		spaceId: string,
		clone: CloneRecord,
	): Promise<"recorded" | "unknown" | "without-folder">;
	setClones(
		spaceId: string,
		input: {
			deviceId: string;
			deviceName: string;
			projectIds: readonly string[];
		},
	): Promise<{ added: string[]; removed: string[] } | null>;
	take(spaceId: string, taken: TakenProjects): Promise<void>;
	forgetDevice(deviceId: string): Promise<void>;
	clones(
		spaceId: string,
		projectIds: readonly string[],
	): Promise<Map<string, DocumentClone[]>>;
};

/** @filledBy engine/log */
export type ProjectLog = {
	append(
		fact: {
			[T in
				| "ProjectAdded"
				| "ProjectRestored"
				| "ProjectRemoved"
				| "ProjectRenamed"
				| "CloneAdded"]: { type: T; payload: EnginePayloads[T] };
		}[
			| "ProjectAdded"
			| "ProjectRestored"
			| "ProjectRemoved"
			| "ProjectRenamed"
			| "CloneAdded"],
		before?: RowBatch,
	): Promise<void>;
};

/** @filledBy engine/log */
export type ThisDevice = {
	deviceId(): Promise<string>;
};

/** @filledBy engine/git */
export type Repos = {
	topLevel(path: string): Promise<string>;
	origin(path: string): Promise<string | null>;
	branches(path: string): Promise<Branches>;
	exists(path: string): boolean;
};

/** @filledBy devices/devices */
export type ProjectDirectory = {
	names(deviceIds: readonly string[]): Promise<Map<string, string>>;
	hostedElsewhere(spaceId: string): Promise<boolean>;
};

/** @filledBy engine/runs */
export type SpaceHolds = {
	unlessHeld<T>(spaceId: string, work: () => Promise<T>): Promise<T>;
};

/** @filledBy engine/wire */
export type NewIds = {
	projectId(): string;
};
