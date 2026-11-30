import type { RunStatus } from "../runs";

export type GlanceTone =
	| "running"
	| "waiting"
	| "sleeping"
	| "finished"
	| "failed"
	| "stopped";

const TONES: Record<RunStatus, GlanceTone> = {
	running: "running",
	waiting: "waiting",
	sleeping: "sleeping",
	finished: "finished",
	failed: "failed",
	stopped: "stopped",
	interrupted: "stopped",
};

export function glanceTone(status: RunStatus): GlanceTone {
	return TONES[status];
}
