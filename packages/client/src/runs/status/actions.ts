import { runActions } from "@nightshift/engine/run-status";

import type { RunResult, RunStatus } from "../types";

export {
	type RunActions,
	runActions,
	whyNot,
} from "@nightshift/engine/run-status";

export type RunActing = {
	action: "stop" | "resume" | "restart" | "rerun";
	settled: boolean;
} | null;

const RESULT_OF: Record<NonNullable<RunActing>["action"], RunStatus> = {
	stop: "stopped",
	resume: "running",
	restart: "running",
	rerun: "running",
};

export function actedRunStatus(
	run: { status: RunStatus; result: RunResult | null; walkedHere: boolean },
	acting: RunActing,
): { status: RunStatus; result: RunResult | null } {
	const real = { status: run.status, result: run.result };
	if (!acting) return real;
	const allowed = runActions(run.status, run.walkedHere, run.result)[
		acting.action
	];
	if (acting.settled && !allowed) return real;
	return { status: RESULT_OF[acting.action], result: null };
}
