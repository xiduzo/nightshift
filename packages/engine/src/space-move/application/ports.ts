import type { RowBatch } from "../../contract";
import type {
	MovedRuns,
	ProjectRow,
	ProjectsMoved,
	ProjectTarget,
	RowMove,
} from "../domain/move";

export type MoveStore = {
	runIds(
		spaceId: string,
		projectIds: readonly string[],
		walkerId?: string,
	): Promise<string[]>;
	projectRows(ids: readonly string[]): Promise<Map<string, ProjectRow>>;
	batchOf(move: RowMove): Promise<RowBatch>;
	emptied(spaceId: string): RowBatch;
	commit(batches: readonly RowBatch[]): Promise<void>;
	spaceExists(spaceId: string): Promise<boolean>;
	holdsRows(spaceId: string): Promise<boolean>;
	forgetRows(spaceId: string): Promise<void>;
};

export type SpaceEntries = {
	move(move: {
		from: string;
		projects: Readonly<Record<string, ProjectTarget>>;
		rows: ReadonlyMap<string, ProjectRow>;
		onlyDevice?: string;
	}): Promise<void>;
	forget(spaceId: string): Promise<void>;
};

/** @filledBy engine/wire */
export type MoveHolds = {
	holdStarts(spaceId: string): Promise<() => void>;
	unlessHeld<T>(spaceId: string, work: () => Promise<T>): Promise<T>;
	holdSchedules(): Promise<() => void>;
};

/** @filledBy engine/log */
export type ThisWalker = {
	walkerId(): Promise<string>;
};

/** @filledBy engine/wire */
export type MoveRows = (runs: MovedRuns) => Promise<RowBatch>;

/** @filledBy engine/wire */
export type Reread = {
	reread(runIds: readonly string[]): void;
};

/** @filledBy engine/wire */
export type ProjectsMovedHook = {
	moved?(move: ProjectsMoved): Promise<void>;
};

/** @filledBy engine/projects */
export type ProjectLookup = {
	find(projectId: string, spaceId: string): Promise<unknown>;
	refuseMove(projectId: string, from: string, to: string): Promise<void>;
};

/** @filledBy engine/wire */
export type ProjectRuns = {
	runIds(projectId: string): Promise<string[]>;
	isActive(runId: string): boolean;
};

/** @filledBy engine/log */
export type MoveLog = {
	projectMoved(move: {
		projectId: string;
		from: string;
		to: string;
	}): Promise<void>;
};
