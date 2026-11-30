export type RunResult = "done" | "nothing-to-do" | "failed";

export type RunStatus =
	| "running"
	| "waiting"
	| "sleeping"
	| "finished"
	| "stopped"
	| "failed"
	| "interrupted";

const ENDED_EARLY: ReadonlySet<RunStatus> = new Set([
	"failed",
	"stopped",
	"interrupted",
]);

export function endedEarly(status: RunStatus): boolean {
	return ENDED_EARLY.has(status);
}
