const DAY_MS = 24 * 60 * 60_000;

export type RunBranchState = {
	name: string;
	commit: string;
	unsaved: number;
};

export type RunCopyHead = {
	commit: string;
	branch: string | null;
	unsaved: number;
};

export type RunCopyState = {
	worktreePath: string;
	exists: boolean;
	registered: boolean;
	changes: number | null;
	head: RunCopyHead | null;
	branches: RunBranchState[];
};

export const RUN_COPY_DAYS = 1;

export function hasLeftovers(state: RunCopyState): boolean {
	return state.exists || state.registered || state.branches.length > 0;
}

export function whyLeave(state: RunCopyState): string | null {
	if (!state.exists) return null;
	if (!state.registered) return "git does not know its folder";
	if (state.changes === null || state.head === null) {
		return "git could not tell what is in it";
	}
	return null;
}

export function workToKeep(state: RunCopyState): {
	copy: boolean;
	branches: RunBranchState[];
} {
	return {
		copy:
			state.exists &&
			state.head !== null &&
			((state.changes ?? 0) > 0 || state.head.unsaved > 0),
		branches: state.branches.filter((branch) => branch.unsaved > 0),
	};
}

export function cleanupTime(
	run: { createdAt: number; endedAt: number | null },
	afterDays: number,
): number {
	return (run.endedAt ?? run.createdAt) + afterDays * DAY_MS;
}

export type WorktreeRemoved = {
	projectId: string;
	runId: string;
	worktreePath: string | null;
	branches: string[];
	kept?: string[];
	expired?: string[];
};

export function lastChangeCleanupTime(
	lastChange: number,
	afterDays: number,
): number {
	return lastChange + afterDays * DAY_MS;
}
