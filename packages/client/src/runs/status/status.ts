import type { RunResult, RunStatus } from "../types";

export type RunGroup =
	| "running"
	| "needs-you"
	| "failed"
	| "stopped"
	| "finished";

const GROUP_OF: Record<RunStatus, RunGroup> = {
	running: "running",
	sleeping: "running",
	waiting: "needs-you",
	failed: "failed",
	stopped: "stopped",
	interrupted: "stopped",
	finished: "finished",
};

const STATUSES = Object.keys(GROUP_OF) as RunStatus[];

export function hasEnded(status: RunStatus): boolean {
	const group = GROUP_OF[status];
	return group !== "running" && group !== "needs-you";
}

export function groupStatuses(...groups: RunGroup[]): RunStatus[] {
	return STATUSES.filter((status) => groups.includes(GROUP_OF[status]));
}

const STATUS_LABELS: Record<RunStatus, string> = {
	running: "Running",
	waiting: "Waiting for you",
	sleeping: "Sleeping",
	finished: "Finished",
	stopped: "Stopped",
	failed: "Failed",
	interrupted: "Interrupted",
};

export function runStatusLabel(status: RunStatus): string {
	return STATUS_LABELS[status];
}

export type StatusKey = RunStatus | "nothing-to-do";

export type RunStatusView = {
	key: StatusKey;
	word: string;
	group: RunGroup;
	ended: boolean;
};

export function statusOf(run: {
	status: RunStatus;
	result?: RunResult | null;
}): RunStatusView {
	const nothing = run.status === "finished" && run.result === "nothing-to-do";
	return {
		key: nothing ? "nothing-to-do" : run.status,
		word: nothing ? "Nothing to do" : STATUS_LABELS[run.status],
		group: GROUP_OF[run.status],
		ended: hasEnded(run.status),
	};
}
