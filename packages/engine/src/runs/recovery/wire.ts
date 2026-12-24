import type { Access } from "../../access";
import { NIGHT_SHIFT } from "../../contract";
import { openWork } from "../../graph";
import { foldRun, type WaitReason } from "../../log";
import { awaitsWorktree, runUnread, runWorktree } from "../../read";
import type { RunFacts, StartHolds, Turns } from "../walk";
import { resumeGrace } from "./adapters/in/resume-grace";
import {
	type DrizzleOpenWorkDeps,
	drizzleOpenWork,
} from "./adapters/out/drizzle-open-work";
import {
	type DrizzleWaitsDeps,
	drizzleWaits,
} from "./adapters/out/drizzle-waits";
import { fsWorkplaces } from "./adapters/out/fs-workplaces";
import { type CheckResumePorts, checkResume } from "./application/check-resume";
import { recoverRuns } from "./application/recover-runs";
import { resumeInterruptedRun } from "./application/resume-interrupted-run";
import { signalProjectRuns } from "./application/signal-project-runs";
import { stopRunForNightShift } from "./application/stop-run-for-night-shift";
import { wakeSleepingRuns } from "./application/wake-sleeping-runs";
import type { ProjectSignal, SignalTally } from "./domain/signal-match";

export type RecoveryDeps = {
	openWork: DrizzleOpenWorkDeps;
	waits: DrizzleWaitsDeps;
	facts: Pick<RunFacts, "state">;
	turns: Turns;
	holds: Pick<StartHolds, "start">;
	openRun: Access["openRun"];
	schedulerOn: CheckResumePorts["schedulerOn"];
	settings: CheckResumePorts["settings"];
	now(): number;
	placedElsewhere?: CheckResumePorts["placedElsewhere"];
	resumeGraceMs: number;
	signal?: AbortSignal;
};

export type Recovery = {
	recoverRuns(): Promise<void>;
	armResumes(): void;
	signalProjectRuns(
		projectId: string,
		signal: ProjectSignal,
	): Promise<SignalTally>;
	wakeSleepingRuns(reason: WaitReason): Promise<void>;
	stopRunForNightShift(runId: string): Promise<void>;
};

export function wireRecovery(deps: RecoveryDeps): Recovery {
	const { facts, turns, openRun } = deps;
	const work = drizzleOpenWork(deps.openWork);
	const waits = drizzleWaits(deps.waits);
	const check = checkResume({
		openRun,
		workplaces: fsWorkplaces(),
		schedulerOn: deps.schedulerOn,
		settings: deps.settings,
		now: deps.now,
		flowOf: deps.openWork.flowOf,
		placedElsewhere: deps.placedElsewhere,
		worktreeOf: runWorktree,
		awaitsWorktree,
	});
	const recover = recoverRuns({
		openWork: work,
		turns,
		unread: (runId) =>
			openRun(NIGHT_SHIFT, { runId }).then(
				({ run }) => runUnread(run),
				() => null,
			),
		checkResume: check,
		fold: foldRun,
		whatIsOpen: openWork,
	});
	let recovered: Promise<void> = Promise.resolve();
	const grace = resumeGrace({
		graceMs: deps.resumeGraceMs,
		signal: deps.signal,
		resume: resumeInterruptedRun({
			stopped: () => deps.signal?.aborted ?? false,
			recovered: () => recovered,
			openRun,
			holds: deps.holds,
			facts,
			turns,
			checkResume: check,
			openWork: work,
		}),
	});
	return {
		recoverRuns() {
			recovered = recover().then((runs) => grace.keep(runs));
			return recovered;
		},
		armResumes: () => grace.arm(),
		signalProjectRuns: signalProjectRuns({ waits, facts, turns }),
		wakeSleepingRuns: wakeSleepingRuns({ waits, turns }),
		stopRunForNightShift: stopRunForNightShift({ turns }),
	};
}
