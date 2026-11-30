import type { Flow } from "@nightshift/flows";
import { Refusal } from "@nightshift/refusal";
import type { Access } from "../../../access";
import { NIGHT_SHIFT } from "../../../contract";
import type { RunRow, RunState } from "../../../log";
import type { awaitsWorktree, runWorktree } from "../../../read";
import { type ResumeSettings, resumeBlock } from "../domain/resume-block";
import type { Workplaces } from "./ports";

export type CheckResumePorts = {
	openRun: Access["openRun"];
	workplaces: Workplaces;
	schedulerOn: boolean;
	settings(): ResumeSettings;
	now(): number;
	flowOf(row: RunRow): Flow;
	placedElsewhere?(row: RunRow): boolean;
	worktreeOf: typeof runWorktree;
	awaitsWorktree: typeof awaitsWorktree;
};

export const checkResume =
	(ports: CheckResumePorts) =>
	(runId: string, runState: RunState): Promise<string | null> =>
		resumeBlock({
			schedulerOn: ports.schedulerOn,
			settings: ports.settings,
			now: ports.now,
			run: runState,
			async record() {
				const row = await ports.openRun(NIGHT_SHIFT, { runId }).then(
					({ run }) => run,
					(error: unknown) => {
						if (error instanceof Refusal && error.kind === "not-found") {
							return null;
						}
						throw error;
					},
				);
				if (!row) return null;
				return {
					ownResume: () => ports.flowOf(row).policy?.resumeInterruptedRuns,
					placedElsewhere: () => ports.placedElsewhere?.(row) ?? false,
					awaitsWorktree: () => ports.awaitsWorktree(row, runState),
					worktreeThere: () =>
						ports.workplaces.there(
							ports.worktreeOf(row, runState).worktreePath,
						),
				};
			},
		});
