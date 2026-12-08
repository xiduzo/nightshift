import type { RunStatus } from "../../../run-status";
import type {
	FileSpace,
	HistoryRun,
	KeptRunFiles,
	RemovedRunFiles,
} from "../domain/retention";
import type { RunFile } from "../domain/run-files";
import type { RunCopyState, WorktreeRemoved } from "../domain/safety";

/** @filledBy engine/wire */
export type CleanupRuns = {
	listRuns(
		spaceId: string,
		projectId: string,
	): Promise<
		{
			id: string;
			status: RunStatus;
			createdAt: number;
			endedAt: number | null;
			baseRef: string;
		}[]
	>;
	runStatus(runId: string): Promise<RunStatus | null>;
	runRow(runId: string): Promise<{ projectId: string; createdAt: Date }>;
	runState(runId: string): Promise<{
		status: RunStatus;
		end: { at: number } | null;
		runFolder: boolean;
	}>;
	flowUnread(runId: string): Promise<boolean>;
	isActive(runId: string): boolean;
	anyActive(): boolean;
};

/** @filledBy engine/projects */
export type CleanupProjects = {
	list(): Promise<{ id: string; spaceId: string; repoPath: string }[]>;
};

/** @filledBy engine/wire */
export type CleanupGround = {
	now(): number;
	viewRanges: readonly number[];
	settings(): {
		cleanUpRuns: boolean;
		cleanUpAfterDays: number;
		runsToKeepPerFlow: number;
		host: boolean;
	};
};

/** @filledBy engine/git */
export type RunBranches = {
	inspect(
		repoPath: string,
		runs: readonly { shortId: string; baseRef: string }[],
	): Promise<Map<string, RunCopyState>>;
	listKept(
		repoPath: string,
	): Promise<Map<string, { ref: string; commit: string }[]>>;
	commitChanges(cwd: string, message: string): Promise<string>;
	keep(repoPath: string, ref: string, commit: string): Promise<void>;
	deleteRef(repoPath: string, ref: string): Promise<void>;
	removeWorktree(
		repoPath: string,
		worktreePath: string,
		options?: { force?: boolean },
	): Promise<void>;
	deleteBranch(repoPath: string, name: string): Promise<void>;
	prune(repoPath: string): Promise<void>;
	keptRefs(shortId: string): { copy: string; branch(name: string): string };
};

/** @filledBy engine/run-folders */
export type RunFolderFiles = {
	path(runId: string): string;
	runIds(): Promise<string[]>;
	list(runId: string): Promise<{ files: RunFile[]; more: boolean } | null>;
	file(
		runId: string,
		path: string,
	): Promise<{ file: RunFile; path: string } | null>;
	lastChange(runId: string): Promise<number | null>;
	remove(runId: string): Promise<void>;
};

export type RemovalLog = {
	removed(removal: WorktreeRemoved): Promise<void>;
	removals(projectId: string): Promise<
		{
			at: number;
			runId: string;
			kept: boolean;
			expired: boolean;
			copy: boolean;
		}[]
	>;
};

export type RunHistoryStore = {
	runs(): Promise<HistoryRun[]>;
	known(runIds: readonly string[]): Promise<Set<string>>;
	forget(runIds: readonly string[]): Promise<void>;
	space(): Promise<FileSpace>;
	compact(): Promise<void>;
};

export type RunHistoryFiles = {
	kept(): Promise<KeptRunFiles[]>;
	remove(runId: string): Promise<RemovedRunFiles>;
};

/** @filledBy engine/wire */
export type UnsentRuns = {
	unsent(runIds: readonly string[]): Promise<Set<string>>;
};
